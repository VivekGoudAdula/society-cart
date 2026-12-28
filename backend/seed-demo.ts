import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { connect } from "./database";
import { hashAccountPassword } from "./accounts";
import { fullKiranaShop } from "../frontend/src/catalog";
import { first } from "./rounds";
import type { Room } from "./room-api";
import {
  clearDemoDataForStore,
  DEMO_ACCOUNTS,
  DEMO_PASSWORD,
  DEMO_SOCIETY_CODE,
  DEMO_STORE_CODE,
  loadDemoDataForStore,
} from "./demo";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = join(__dirname, ".env");
if (!process.env.MONGODB_URI && existsSync(envPath)) {
  const parsed = parseEnv(readFileSync(envPath, "utf8"));
  for (const [k, v] of Object.entries(parsed)) {
    if (v !== undefined && process.env[k] === undefined) process.env[k] = v;
  }
}

async function run() {
  const clearOnly = process.argv.includes("--clear");
  const dbConn = await connect();
  const { client, db, users } = dbConn;
  const societies = db.collection<{ _id: string; room: Room }>("societies");

  try {
    const accountIds: Record<string, string> = {};
    for (const acc of DEMO_ACCOUNTS) {
      const existing = await users.findOne({ email: acc.email });
      const { salt, hash } = await hashAccountPassword(DEMO_PASSWORD);
      const id = existing?._id || randomUUID();
      accountIds[acc.email] = id;
      if (existing) {
        await users.updateOne(
          { _id: id },
          { $set: { name: acc.name, role: acc.role, address: acc.address, salt, hash } },
        );
      } else {
        await users.insertOne({
          _id: id,
          email: acc.email,
          salt,
          hash,
          name: acc.name,
          role: acc.role,
          address: acc.address,
        });
      }
    }

    const merchantId = accountIds["merchant@demo.societycart.in"];
    const coordId = accountIds["coordinator@demo.societycart.in"];
    const res1Id = accountIds["resident@demo.societycart.in"];
    const res2Id = accountIds["resident2@demo.societycart.in"];

    const existingMaster = await societies.findOne({ _id: DEMO_STORE_CODE });
    const starter = fullKiranaShop();
    const masterRoom: Room = existingMaster?.room ?? {
      name: "Ramesh Kirana (Demo)",
      store: "Ramesh Kirana (Demo)",
      storeOwner: merchantId,
      isDemo: true,
      packed: false,
      version: 1,
      shop: starter,
      round: first(),
      history: [],
      members: [
        {
          name: "Ramesh Gupta",
          flat: "STORE",
          token: randomUUID(),
          account: merchantId,
          merchant: true,
          approved: true,
          packs: starter.products.map(() => 0),
        },
      ],
      messages: [],
    };
    masterRoom.storeOwner = merchantId;
    masterRoom.isDemo = true;
    if (!masterRoom.members.some((m) => m.account === merchantId)) {
      masterRoom.members.push({
        name: "Ramesh Gupta",
        flat: "STORE",
        token: randomUUID(),
        account: merchantId,
        merchant: true,
        approved: true,
        packs: masterRoom.shop.products.map(() => 0),
      });
    }
    if (existingMaster) {
      await societies.replaceOne({ _id: DEMO_STORE_CODE }, { room: masterRoom });
    } else {
      await societies.insertOne({ _id: DEMO_STORE_CODE, room: masterRoom });
    }

    const existingSociety = await societies.findOne({ _id: DEMO_SOCIETY_CODE });
    const baseProducts = masterRoom.shop.products;
    const ensureSocMember = (
      members: Room["members"],
      spec: { name: string; flat: string; account: string; coordinator?: boolean; merchant?: boolean },
    ) => {
      const existing = members.find((m) => m.account === spec.account || m.flat === spec.flat);
      if (existing) {
        existing.name = spec.name;
        existing.flat = spec.flat;
        existing.account = spec.account;
        existing.coordinator = Boolean(spec.coordinator);
        existing.merchant = Boolean(spec.merchant);
        existing.approved = true;
      } else {
        members.push({
          ...spec,
          token: randomUUID(),
          approved: true,
          packs: baseProducts.map(() => 0),
        });
      }
    };

    const societyRoom: Room = existingSociety?.room ?? {
      name: "Greenview Residency (Demo)",
      store: "Ramesh Kirana (Demo)",
      storeOwner: merchantId,
      storeCode: DEMO_STORE_CODE,
      sharedInventory: true,
      isDemo: true,
      packed: false,
      version: 1,
      shop: structuredClone(masterRoom.shop),
      round: first(),
      history: [],
      members: [],
      messages: [],
    };
    societyRoom.storeOwner = merchantId;
    societyRoom.storeCode = DEMO_STORE_CODE;
    societyRoom.sharedInventory = true;
    societyRoom.isDemo = true;
    ensureSocMember(societyRoom.members, {
      name: "Vikram Iyer",
      flat: "COORD",
      account: coordId,
      coordinator: true,
    });
    ensureSocMember(societyRoom.members, {
      name: "Ramesh Gupta",
      flat: "STORE",
      account: merchantId,
      merchant: true,
    });
    ensureSocMember(societyRoom.members, {
      name: "Priya Nair",
      flat: "A-101",
      account: res1Id,
    });
    ensureSocMember(societyRoom.members, {
      name: "Rani Kapoor",
      flat: "A-102",
      account: res2Id,
    });

    if (existingSociety) {
      await societies.replaceOne({ _id: DEMO_SOCIETY_CODE }, { room: societyRoom });
    } else {
      await societies.insertOne({ _id: DEMO_SOCIETY_CODE, room: societyRoom });
    }

    if (clearOnly) {
      await clearDemoDataForStore(db, merchantId);
      console.log(`Cleared demo data for ${DEMO_SOCIETY_CODE} (${DEMO_STORE_CODE}).`);
    } else {
      const result = await loadDemoDataForStore(db, merchantId);
      console.log(
        `Seeded demo data for ${result.demoCode}: ${result.khataCount} Khata customers, ${result.daybookCount} Daybook entries, ${result.publicOrderCount} public store orders.`,
      );
      console.log("Demo login password:", DEMO_PASSWORD);
    }
  } finally {
    await client.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
