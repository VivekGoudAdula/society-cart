import type { Db } from "mongodb";
import type { Room } from "./room-api";
import { compile } from "../frontend/src/buying";
import { productBase, type Product } from "../frontend/src/catalog";
import {
  istDateKey,
  summarizeDaybook,
  type DaybookEntry,
} from "../frontend/src/daybookModel";
import { outstanding, reminder, type Customer } from "../frontend/src/ledger";
import { syncAutoDaybookEntries } from "./daybook";
import { insights } from "./insights";
import { ensureStoreSlug, type PublicOrder } from "./public-store";
import { purchaseList } from "./reorder";
import type {
  TodayClosingRound,
  TodayLowStockItem,
  TodayOverdueCustomer,
  TodayPendingDelivery,
  TodaySummary,
} from "../frontend/src/todayModel";

export type {
  TodayClosingRound,
  TodayLowStockItem,
  TodayOverdueCustomer,
  TodayPendingDelivery,
  TodaySummary,
};

type SnapshotInput = {
  now: number;
  storeName: string;
  slug: string;
  upi: string;
  spaces: { _id: string; room: Room }[];
  masterProducts: Product[];
  daybookRows: DaybookEntry[];
  khataCustomers: Customer[];
  publicOrders: PublicOrder[];
};

/** Compute all merchant Today screen cards from canonical Daybook, Khata, Reorder, Rounds, Public Orders, and Insights data. */
export function buildTodayFromSnapshot(input: SnapshotInput): TodaySummary {
  const {
    now,
    storeName,
    slug,
    upi,
    spaces,
    masterProducts,
    daybookRows,
    khataCustomers,
    publicOrders,
  } = input;
  const today = istDateKey(now);

  // 1. Today's collections (Daybook Cash + UPI today, plus Khata payments received today).
  const daySummary = summarizeDaybook(daybookRows, today);
  const khataReceived = daySummary.rows
    .filter((row) => !daySummary.superseded.has(row.id) && row.source === "khata")
    .reduce((total, row) => total + row.amount, 0);

  // 2. Reorder + 3. Low-stock items (stock below needed demand or at/below per-item threshold).
  const rooms = spaces.map((s) => s.room);
  const reorderRows = purchaseList(masterProducts, rooms);
  const neededReorder = reorderRows.filter((row) => row.suggested > 0);
  const lowStock: TodayLowStockItem[] = [];
  masterProducts.forEach((product, index) => {
    if (!product.active) return;
    const row = reorderRows[index];
    if (!row) return;
    const { packSize, baseUnit } = productBase(product);
    const neededPacks = Number((row.needed / packSize).toFixed(2));
    const remainingPacks = Number((product.stock - neededPacks).toFixed(2));
    const threshold =
      typeof product.threshold === "number" &&
      Number.isFinite(product.threshold) &&
      product.threshold >= 0
        ? product.threshold
        : 5;
    const belowDemand = row.needed > row.stock;
    const belowThreshold = threshold > 0 ? remainingPacks <= threshold : product.stock <= 0;
    if (belowDemand || product.stock <= 0 || belowThreshold) {
      lowStock.push({
        name: product.name,
        unit: baseUnit,
        stockPacks: product.stock,
        neededPacks,
        remainingPacks,
        threshold,
        belowDemand,
      });
    }
  });
  lowStock.sort(
    (a, b) =>
      Number(b.belowDemand) - Number(a.belowDemand) ||
      a.remainingPacks - b.remainingPacks ||
      a.name.localeCompare(b.name),
  );

  // 4. Pending deliveries, rounds closing soon (with countdown), and waiting unlisted requests.
  const pendingDeliveries: TodayPendingDelivery[] = [];
  const closingSoon: TodayClosingRound[] = [];
  const unlistedGroupKeys = new Set<string>();
  for (const { _id: code, room } of spaces) {
    const round = room.round;
    if (!round) continue;
    const goods = round.catalog || room.shop.products;
    const compiled = compile(round.orders ?? room.members, round.rates, goods);
    if (round.status === "Closed") {
      const flatSet = new Set(compiled.flats.map((f) => f.flat));
      for (const req of round.requests ?? []) {
        if (req.status === "confirmed") flatSet.add(req.flat);
      }
      if (flatSet.size > 0) {
        pendingDeliveries.push({
          code,
          society: room.name,
          title: round.title,
          flatsPending: flatSet.size,
          ...(room.isDemo || round.isDemo ? { isDemo: true } : {}),
        });
      }
    } else if (round.status === "Open") {
      if (round.deadline > now) {
        closingSoon.push({
          code,
          society: room.name,
          title: round.title,
          deadline: round.deadline,
          flatsCount: compiled.flats.length,
          ...(room.isDemo || round.isDemo ? { isDemo: true } : {}),
        });
      }
      for (const req of round.requests ?? []) {
        if (req.status === "unlisted") {
          unlistedGroupKeys.add(`${req.normalizedName}::${req.unit}`);
        }
      }
    }
  }
  closingSoon.sort((a, b) => a.deadline - b.deadline);

  const newPublicOrdersCount = publicOrders.filter((o) => o.status === "New").length;
  const pendingPublicDeliveries = publicOrders.filter(
    (o) => o.status === "Confirmed" || o.status === "Packed",
  ).length;

  // 5. Udhaar outstanding total, overdue top 3, and Remind shortcut.
  let totalOutstanding = 0;
  const overdueRows: TodayOverdueCustomer[] = [];
  for (const cust of khataCustomers) {
    const { balance, days } = outstanding(cust.entries, now);
    if (balance > 0) {
      totalOutstanding += balance;
      const msg = reminder(cust, storeName, upi);
      overdueRows.push({
        _id: cust._id,
        name: cust.name,
        phone: cust.phone,
        flat: cust.flat,
        preferred_language: cust.preferred_language,
        balance,
        days,
        last_reminded_at: cust.last_reminded_at,
        ...(cust.isDemo ? { isDemo: true } : {}),
        whatsappUrl: msg.url,
        reminderText: msg.text,
      });
    }
  }
  overdueRows.sort((a, b) => b.days - a.days || b.balance - a.balance);

  // 6. Insights summary (week revenue and margin when cost prices exist).
  const report = insights(spaces, now, khataCustomers);

  const hasDemoData =
    spaces.some((s) => Boolean(s.room.isDemo || s.room.round?.isDemo || s.room.history?.some((r) => r.isDemo))) ||
    daybookRows.some((d) => Boolean(d.isDemo)) ||
    khataCustomers.some((c) => Boolean(c.isDemo)) ||
    publicOrders.some((o) => Boolean(o.isDemo));

  return {
    today,
    slug,
    hasDemoData,
    isDemoStore: spaces.some((s) => Boolean(s.room.isDemo)),
    collections: {
      daybookCash: daySummary.cashIn,
      daybookUpi: daySummary.upiIn,
      khataReceived,
      total: daySummary.cashIn + daySummary.upiIn,
    },
    rounds: {
      pendingDeliveries,
      pendingPublicDeliveries,
      closingSoon,
    },
    lowStock,
    udhaar: {
      outstanding: totalOutstanding,
      remindersDueCount: overdueRows.length,
      topOverdue: overdueRows.slice(0, 3),
      upi,
    },
    needsResponse: {
      unlistedCount: unlistedGroupKeys.size,
      newPublicOrdersCount,
      total: unlistedGroupKeys.size + newPublicOrdersCount,
    },
    reorder: {
      itemsToBuy: neededReorder.length,
      estimatedCost: neededReorder.reduce((n, row) => n + (row.cost || 0), 0),
      hasCosts: neededReorder.some((row) => row.cost !== null),
    },
    insightsSummary: {
      weekRevenue: report.week,
      allTimeRevenue: report.revenue,
      margin: report.margin,
      marginPercent: report.marginPercent,
      completedRounds: report.completed,
    },
  };
}

/** Load merchant-scoped Mongo collections and assemble the Today landing screen summary. */
export async function buildTodaySummary(
  db: Db,
  storeId: string,
  now = Date.now(),
): Promise<TodaySummary> {
  await syncAutoDaybookEntries(db, storeId);

  const [allSpaces, daybookRows, khataCustomers, settings, publicOrders] =
    await Promise.all([
      db
        .collection<{ _id: string; room: Room }>("societies")
        .find({ "room.storeOwner": storeId })
        .toArray(),
      db
        .collection<DaybookEntry & { store_id: string }>("daybookEntries")
        .find(
          { store_id: storeId },
          { sort: { created_at: -1 }, limit: 300, projection: { _id: 0, store_id: 0 } },
        )
        .toArray(),
      db
        .collection<Customer & { store_id: string }>("khataCustomers")
        .find({ store_id: storeId }, { projection: { store_id: 0 } })
        .toArray(),
      db
        .collection<{ _id: string; upi?: string; slug?: string }>("merchantSettings")
        .findOne({ _id: storeId }),
      db
        .collection<PublicOrder>("publicOrders")
        .find({ store_id: storeId }, { sort: { created_at: -1 }, limit: 50 })
        .toArray(),
    ]);

  const master = allSpaces.find((s) => !s.room.storeCode) ?? allSpaces[0];
  const linked = allSpaces.filter((s) => s.room.storeCode);
  const spaces = linked.length ? linked : allSpaces;
  const storeName = master?.room.store || "Kirana Store";
  const slug =
    settings?.slug ||
    (master ? await ensureStoreSlug(db, storeId, master.room.store) : "");

  return buildTodayFromSnapshot({
    now,
    storeName,
    slug,
    upi: settings?.upi || "",
    spaces,
    masterProducts: master?.room.shop.products || [],
    daybookRows,
    khataCustomers,
    publicOrders,
  });
}
