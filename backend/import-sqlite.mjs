import { DatabaseSync } from "node:sqlite";
import { MongoClient } from "mongodb";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Offline migration only. The API never opens SQLite or accepts arbitrary database paths.
export async function transfer(source, db, commit) {
  const sql = new DatabaseSync(source, { readOnly: true });
  let users, rooms;
  try {
    sql.exec("BEGIN");
    users = sql
      .prepare("SELECT id,email,salt,hash FROM users")
      .all()
      .map((row) => ({
        _id: row.id,
        email: row.email,
        salt: row.salt,
        hash: Buffer.from(row.hash).toString("hex"),
      }));
    rooms = new Map(
      sql
        .prepare("SELECT code,data FROM rooms")
        .all()
        .map(({ code, data }) => [code, JSON.parse(data)]),
    );
    const ids = new Set(users.map((u) => u._id));
    for (const room of rooms.values()) {
      if (
        !room.members.every(
          (m) =>
            ids.has(m.account) ||
            (room.rehearsal && m.account?.startsWith("sample-")),
        )
      )
        throw Error("Unrecognized demo data");
    }
    for (const { ref, data } of sql
      .prepare("SELECT ref,data FROM sandbox_orders")
      .all()) {
      const [code, id, flat] = JSON.parse(ref);
      const room = rooms.get(code);
      if (!room) throw Error("Missing society");
      (room.tickets ??= {})[id + "-" + flat] = JSON.parse(data);
    }
    sql.exec("COMMIT");
  } finally {
    sql.close();
  }
  const summary = { accounts: users.length, societies: rooms.size };
  if (!commit) return summary;
  if (!users.length) throw Error("No accounts found");
  for (const name of ["users", "societies", "sessions"]) {
    if (await db.collection(name).findOne({}, { projection: { _id: 1 } }))
      throw Error("Destination contains data");
  }
  await db.collection("users").createIndex({ email: 1 }, { unique: true });
  await db.collection("users").insertMany(users);
  if (rooms.size)
    await db
      .collection("societies")
      .insertMany([...rooms].map(([_id, room]) => ({ _id, room })));
  return summary;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const commit = process.argv.includes("--commit");
  let client;
  try {
    if (commit) {
      const uri = process.env.MONGODB_URI;
      if (!uri) throw Error("Missing database URI");
      client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
      await client.connect();
    }
    console.log(
      commit ? "Imported" : "Dry run",
      await transfer(
        resolve("accounts.sqlite"),
        client?.db(process.env.MONGODB_DB || "society_cart"),
        commit,
      ),
    );
  } catch {
    console.error(
      "Import stopped. Check accounts.sqlite, Atlas access and an empty destination. If partially imported, use a fresh database before retrying.",
    );
    process.exitCode = 1;
  } finally {
    await client?.close();
  }
}
