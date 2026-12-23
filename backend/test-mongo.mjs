import { MongoMemoryServer } from "mongodb-memory-server-core";
export function testMongo() {
  return MongoMemoryServer.create({
    binary: { version: process.env.MONGOMS_VERSION || "7.0.24" },
    instance: { ip: "127.0.0.1",launchTimeout:120000,args:["--wiredTigerCacheSizeGB","0.25"] },
  });
}
