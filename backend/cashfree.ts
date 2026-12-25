import { readFileSync, existsSync } from "node:fs";
import { parseEnv } from "node:util";
import { randomUUID } from "node:crypto";
import { compile, extraBill, type BuyingRound } from "../frontend/src/buying";

export function credentials(path: string) {
  const env = {
    ...(existsSync(path) ? parseEnv(readFileSync(path, "utf8")) : {}),
    ...process.env,
  };
  const id = env.CASHFREE_APP_ID?.trim(),
    secret = env.CASHFREE_SECRET_KEY?.trim();
  if (
    !/^sandbox$|^test$/i.test(env.CASHFREE_ENV?.trim() || "") ||
    !id?.startsWith("TEST") ||
    !secret
  )
    throw Error("Cashfree sandbox is not configured.");
  return { id, secret };
}
export function paymentFor(round: BuyingRound, flat: string) {
  const order = round.orders?.find((o) => o.flat === flat);
  const extra = extraBill(round.requests, flat);
  if (round.status === "Open" || (!order && !extra) || !round.rates || !round.catalog)
    throw Error("A closed round and a confirmed order are required.");
  const amount =
    (order ? compile([order], round.rates, round.catalog).bill(order.packs) : 0) +
    extra;
  if (!Number.isSafeInteger(amount) || amount < 1) throw Error("Invalid bill.");
  return amount;
}
export function ticket(amount: number) {
  return {
    id: "sc_" + randomUUID().replaceAll("-", ""),
    key: randomUUID(),
    amount,
  };
}
export async function sandbox(
  keys: { id: string; secret: string },
  t: ReturnType<typeof ticket>,
  create: boolean,
  transport = fetch,
) {
  const url = "https://sandbox.cashfree.com/pg/orders";
  const headers = {
    "x-client-id": keys.id,
    "x-client-secret": keys.secret,
    "x-api-version": "2025-01-01",
    "Content-Type": "application/json",
  };
  const response = await transport(create ? url : url + "/" + t.id, {
    method: create ? "POST" : "GET",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    headers: create ? { ...headers, "x-idempotency-key": t.key } : headers,
    body: create
      ? JSON.stringify({
          order_id: t.id,
          order_currency: "INR",
          order_amount: t.amount,
          customer_details: { customer_id: t.id, customer_phone: "9999999999" },
        })
      : undefined,
  }).catch(() => {
    throw Error("Cashfree sandbox is unreachable. Retry shortly.");
  });
  if (!response.ok)
    throw Error(
      "Cashfree sandbox returned HTTP " +
        response.status +
        ". Retry or check the test credentials.",
    );
  const result = await response.json();
  if (
    result.order_id !== t.id ||
    result.order_currency !== "INR" ||
    Number(result.order_amount) !== t.amount
  )
    throw Error("Payment details did not match the bill.");
  if (result.order_status === "PAID") return { status: "Paid" as const };
  if (["EXPIRED", "TERMINATED"].includes(result.order_status))
    return { status: "Expired" as const };
  if (result.order_status !== "ACTIVE" || !result.payment_session_id)
    throw Error("Checkout is unavailable. Check again shortly.");
  return {
    status: "Pending" as const,
    session: result.payment_session_id as string,
  };
}
