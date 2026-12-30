import { createServer } from "node:http";
import { connect } from "./database";
import { resolve, extname } from "node:path";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { accounts } from "./accounts";
import { roomApi } from "./room-api";
import { voiceRequest } from "./voice";
import { ledger } from "./ledger";
import { findStoreBySlug, publicStoreApi } from "./public-store";
import {processBillJobs} from './bill-delivery'

const root = fileURLToPath(new URL("../../", import.meta.url));
const dist = resolve(root, "frontend/dist");
const port = Number(process.env.PORT || 8080);
const origin = process.env.SC_ORIGIN || "http://127.0.0.1:" + port;
const secure = origin.startsWith("https://");
const apiOnly = process.env.SC_API_ONLY === "1";
const publicHost = apiOnly && secure;
if (process.env.RENDER && !publicHost)
  throw Error("Render needs SC_API_ONLY=1 and HTTPS SC_ORIGIN.");
if (
  new URL(origin).origin !== origin ||
  (!secure &&
    origin !== "http://127.0.0.1:" + port &&
    !(apiOnly && /^http:\/\/127\.0\.0\.1:\d+$/.test(origin)))
)
  throw Error(
    "Set SC_ORIGIN to the public HTTPS origin without a trailing slash.",
  );
const db = await connect();
const { auth, session } = accounts(db, secure);
const room = roomApi(":memory:", db.store,undefined,undefined,db.db);
const types: Record<string, string> = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};
const files = new Map<string, Buffer>();
for (const dir of apiOnly ? [] : ["", "assets/"]) {
  for (const f of readdirSync(resolve(dist, dir)))
    if (Object.hasOwn(types, extname(f)))
      files.set("/" + dir + f, readFileSync(resolve(dist, dir, f)));
}
const html = apiOnly
  ? ""
  : readFileSync(resolve(dist, "index.html"), "utf8").replace(
      "<head>",
      '<head><meta name="society-accounts" content="required">',
    );
const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Content-Security-Policy",
    "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  );
  res.setHeader("Referrer-Policy", "same-origin");
  try {
    const url = req.url?.split("?")[0] || "/";
    if (url === "/healthz") {
      await db.db.command({ ping: 1 });
      return res.end("ok");
    }
    if (url.startsWith("/api/")) {
      const reject = (status: number, error: string) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error }));
      };
      if (
        req.method !== "POST" ||
        req.headers.origin !== origin ||
        req.headers["content-type"] !== "application/json"
      )
        return reject(403, "Invalid request origin or format.");
      if (url === "/api/public") {
        return await publicStoreApi(req, res, db.db);
      }
      if (url === "/api/ledger") {
        const {user}=await session(req);
        if(user?.role!=="merchant")return reject(403,"Sign in as the store owner.");
        return await ledger(req,res,db.db,String(user.id));
      }
      if (url === "/api/voice") {
        const {user} = await session(req);
        return await voiceRequest(
          req,
          res,
          user?.role === "merchant"
            ? undefined
            : async (slug) => Boolean(await findStoreBySlug(db.db, slug)),
        );
      }
      if (url === "/api/room") {
        const { user } = await session(req);
        if (!user) return reject(401, "Please sign in again.");
        if(!user.role)return reject(403,'Account role is not configured.');
        return await room(req, res, String(user.id),user.role);
      }
      if (url.startsWith("/api/auth/"))
        return await auth(req, res, url.slice(10));
      return reject(404, "Unknown endpoint.");
    }
    if (!apiOnly && (url === "/" || url === "/index.html" || /^\/s\/[a-z0-9-]+$/i.test(url) || /^\/b\/[a-f0-9]+\/?$/i.test(url))) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end(html);
    }
    if (files.has(url)) {
      res.setHeader("Content-Type", types[extname(url)]);
      if (url.startsWith("/assets/"))
        res.setHeader("Cache-Control", "public,max-age=31536000,immutable");
      return res.end(files.get(url));
    }
    res.writeHead(404).end();
  } catch {
    if (!res.headersSent)
      res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Service unavailable." }));
  }
});
server.listen(port, publicHost ? "0.0.0.0" : "127.0.0.1", () =>
  console.log("Society Cart listening at " + origin),
);
let delivering=false
const deliveryTimer=setInterval(async()=>{
  if(delivering)return
  delivering=true
  try{await processBillJobs(db.db)}catch{console.error('Bill delivery worker unavailable')}finally{delivering=false}
},10000)
deliveryTimer.unref()
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => server.close(() => db.client.close()));
