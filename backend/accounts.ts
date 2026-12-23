import {
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import type { Database } from "./database";
import { MongoServerError } from "mongodb";
import type { IncomingMessage, ServerResponse } from "node:http";

const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
const lifetime = 7 * 86400;

export function accounts(db: Database, secure: boolean) {
  const cookie = secure ? "__Host-society" : "sc_local";
  const attempts = new Map<string, number>();
  let reset = Date.now() + 60000,
    working = 0;
  async function session(req: IncomingMessage) {
    const raw = req.headers.cookie
      ?.split("; ")
      .find((c) => c.startsWith(cookie + "="))
      ?.slice(cookie.length + 1);
    const key = digest(raw || "");
    const record = raw
      ? await db.sessions.findOne({ _id: key, expires: { $gt: new Date() } })
      : null;
    const user = record ? { id: record.account } : null;
    return { key, user };
  }
  async function auth(
    req: IncomingMessage,
    res: ServerResponse,
    action: string,
  ) {
    function send(status: number, data: unknown) {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    }
    const { key, user } = await session(req);
    if (action === "session") {
      if (!user) return send(200, null);
      const profile = await db.users.findOne(
        { _id: user.id },
        { projection: { email: 1 } },
      );
      if (!profile) return send(200, null);
      return send(200, {
        email: profile.email,
        profiles: await db.profiles(user.id),
      });
    }
    async function rotate(id?: string) {
      const raw = id ? randomBytes(32).toString("hex") : "";
      await db.sessions.deleteOne({ _id: key });
      if (id)
        await db.sessions.insertOne({
          _id: digest(raw),
          account: id,
          expires: new Date(Date.now() + lifetime * 1000),
        });
      res.setHeader(
        "Set-Cookie",
        cookie +
          "=" +
          raw +
          "; HttpOnly; SameSite=Lax; Path=/; Max-Age=" +
          (id ? lifetime : 0) +
          (secure ? "; Secure" : ""),
      );
      send(200, { ok: true });
    }
    if (action === "logout") return rotate();
    if (!["register", "login"].includes(action))
      return send(404, { error: "Unknown action." });
    if (Date.now() >= reset) {
      attempts.clear();
      reset = Date.now() + 60000;
    }
    const ip = req.socket.remoteAddress || "";
    const count = (attempts.get(ip) || 0) + 1;
    attempts.set(ip, count);
    if (count > 30 || working >= 4)
      return send(429, { error: "Please wait a minute and try again." });
    let body = "";
    req.setEncoding("utf8");
    for await (const part of req) {
      body += part;
      if (body.length > 2048) return send(413, { error: "Request too large." });
    }
    let data;
    try {
      data = JSON.parse(body);
    } catch {
      return send(400, { error: "Invalid request." });
    }
    const email =
      typeof data?.email === "string" ? data.email.trim().toLowerCase() : "";
    const password = data?.password;
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      typeof password !== "string" ||
      password.length < 15 ||
      password.length > 128
    )
      return send(400, {
        error: "Enter an email and a password of 15–128 characters.",
      });
    working++;
    try {
      const row = await db.users.findOne({ email });
      const salt = row?.salt ?? randomBytes(16).toString("hex");
      const hash = await derive(password, salt);
      if (action === "register") {
        const id = randomUUID();
        try {
          await db.users.insertOne({
            _id: id,
            email,
            salt,
            hash: hash.toString("hex"),
          });
        } catch (e) {
          if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
          return send(409, {
            error: "Unable to register this email. Try signing in.",
          });
        }
        return rotate(id);
      }
      if (!row || !timingSafeEqual(Buffer.from(row.hash, "hex"), hash))
        return send(401, { error: "Incorrect email or password." });
      return rotate(row._id);
    } finally {
      working--;
    }
  }
  return { auth, session };
}
