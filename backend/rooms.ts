import type { IncomingMessage, ServerResponse } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { credentials, sandbox } from "./cashfree";
import { roomApi, type Room } from "./room-api";

// Only the unauthenticated Vite demo uses this local adapter.
export function rooms(path: string, gateway = sandbox, getKeys = credentials) {
  const db = new DatabaseSync(path);
  db.exec(
    "CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY,data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sandbox_orders (ref TEXT PRIMARY KEY,data TEXT NOT NULL)",
  );
  const insert = db.prepare("INSERT OR IGNORE INTO rooms VALUES (?,?)");
  const update = db.prepare(
    "UPDATE rooms SET data=? WHERE code=? AND json_extract(data,'$.version')=?",
  );
  const handler = roomApi(
    path,
    {
      seed(room) {
        insert.run("GREEN24", JSON.stringify(room));
      },
      async load(code) {
        const row = db.prepare("SELECT data FROM rooms WHERE code=?").get(code);
        if (!row) return;
        const room: Room = JSON.parse(String(row.data));
        if (!room.tickets && room.round?.payments) {
          for (const flat of Object.keys(room.round.payments)) {
            const ticket = db
              .prepare("SELECT data FROM sandbox_orders WHERE ref=?")
              .get(JSON.stringify([code, room.round.id, flat]));
            if (ticket)
              (room.tickets ??= {})[room.round.id + "-" + flat] = JSON.parse(
                String(ticket.data),
              );
          }
        }
        return room;
      },
      async save(code, room, create) {
        const data = JSON.stringify(room);
        return !!(
          create
            ? insert.run(code, data)
            : update.run(data, code, room.version - 1)
        ).changes;
      },
    },
    gateway,
    getKeys,
  );
  // Keep 2-arg arity so Connect/Vite middleware does not treat it as a 4-arg error handler.
  return (req: IncomingMessage, res: ServerResponse) => handler(req, res);
}
