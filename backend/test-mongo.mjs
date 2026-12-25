import { MongoMemoryReplSet } from "mongodb-memory-server-core";
export function testMongo() {
  return MongoMemoryReplSet.create({
    binary: { version: process.env.MONGOMS_VERSION || "7.0.24" },
    replSet: { count: 1, ip: "127.0.0.1", args:["--wiredTigerCacheSizeGB","0.25"] },
  });
}
