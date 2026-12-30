import { MongoClient, MongoServerError } from "mongodb";
import type { Room, RoomStore } from "./room-api";
import { AsyncLocalStorage } from "node:async_hooks";
import type { ClientSession } from "mongodb";

type User = { _id: string; email: string; phone?:string; billingEmail?:string; whatsappConsent?:boolean; salt: string; hash: string; name?:string; role?:'resident'|'coordinator'|'merchant'; address?:string };
type Session = { _id: string; account: string; expires: Date };
export async function connect(
  uri = process.env.MONGODB_URI,
  name = process.env.MONGODB_DB || "society_cart_app",
) {
  if (!uri || (process.env.RENDER && !uri.startsWith("mongodb+srv://")))
    throw Error("Set MONGODB_URI to the Atlas connection string.");
  if (!/^[A-Za-z0-9_-]{1,60}$/.test(name)) throw Error("Invalid MONGODB_DB.");
  let client: MongoClient | undefined;
  try {
    client = new MongoClient(uri, {
      maxPoolSize: 8,
      minPoolSize: 0,
      maxIdleTimeMS: 60000,
      serverSelectionTimeoutMS: 10000,
      ignoreUndefined: true,
    });
    await client.connect();
    const db = client.db(name);
    const users = db.collection<User>("users");
    const sessions = db.collection<Session>("sessions");
    const societies = db.collection<{ _id: string; room: Room }>("societies");
    const transactionContext = new AsyncLocalStorage<ClientSession>();
    await Promise.all([
      users.createIndex({ email: 1 }, { unique: true }),
      users.createIndex({ phone: 1 }, { unique: true, sparse: true }),
      db.collection('billEmailLimits').createIndex({expires:1},{expireAfterSeconds:0}),
      sessions.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
      db.collection('khataCustomers').createIndex({store_id:1,'entries.id':1},{unique:true,partialFilterExpression:{'entries.id':{$exists:true}}}),
      db.collection('daybookEntries').createIndex({store_id:1,id:1},{unique:true}),
      db.collection('daybookEntries').createIndex({store_id:1,date:-1,created_at:-1}),
      db.collection('merchantSettings').createIndex({slug:1},{unique:true,sparse:true}),
      db.collection('publicOrders').createIndex({store_id:1,created_at:-1}),
      db.collection('billLinks').createIndex({token:1},{unique:true}),
      societies.createIndex({ "room.members.account": 1 }),
    ]);
    const store: RoomStore = {
      async load(code) {
        return (await societies.findOne({ _id: code },{session:transactionContext.getStore()}))?.room;
      },
      async linked(code) {
        return societies.find({"room.storeCode":code},{session:transactionContext.getStore()}).toArray().then(rows=>rows.map(row=>({code:row._id,room:row.room})));
      },
      async transaction<T>(fn:()=>Promise<T>):Promise<T> {
        const session=client!.startSession();
        try {
          return await session.withTransaction(()=>transactionContext.run(session,fn));
        } finally {await session.endSession()}
      },
      async save(code, room, create) {
        if (create) {
          try {
            await societies.insertOne({ _id: code, room },{session:transactionContext.getStore()});
            return true;
          } catch (e) {
            if (e instanceof MongoServerError && e.code === 11000) return false;
            throw e;
          }
        }
        // All changes to a round and its payment references commit together.
        const result = await societies.replaceOne(
          { _id: code, "room.version": room.version - 1 },
          { room }, {session:transactionContext.getStore()},
        );
        return result.matchedCount === 1;
      },
    };
    async function profiles(account: string) {
      return societies
        .aggregate([
          { $match: { "room.members.account": account } },
          {
            $project: {
              name: "$room.name",
              member: {
                $first: {
                  $filter: {
                    input: "$room.members",
                    as: "m",
                    cond: { $eq: ["$$m.account", account] },
                  },
                },
              },
            },
          },
          {
            $project: {
              _id: 0,
              code: "$_id",
              token: "$member.token",
              label: { $concat: ["$name", " · ", "$member.flat"] },
            },
          },
        ])
        .toArray();
    }
    return { client, db, users, sessions, profiles, store };
  } catch (err) {
    const info =
      err instanceof Error
        ? `${err.name}${"code" in err ? ` (${String((err as { code?: unknown }).code)})` : ""}`
        : "unknown error";
    console.error("MongoDB startup error:", info);
    await client?.close();
    throw Error(
      "MongoDB startup failed. Check credentials, database permissions and Atlas network access.",
    );
  }
}
export type Database = Awaited<ReturnType<typeof connect>>;
