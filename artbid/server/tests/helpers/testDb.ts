import { existsSync } from "node:fs";
import { MongoMemoryReplSet } from "mongodb-memory-server";

/**
 * ISOLATED test database. Starts a throw-away single-node replica set (transactions + change streams need one)
 * in a temp folder. It never touches the team's Atlas database from .env.
 *
 * Uses a locally installed mongod when available (MONGOMS_SYSTEM_BINARY or the default Windows install path),
 * otherwise mongodb-memory-server downloads one the first time.
 */
const WINDOWS_DEFAULTS = ["8.2", "8.0", "7.0"].map((v) => `C:/Program Files/MongoDB/Server/${v}/bin/mongod.exe`);

export async function startTestDb() {
  const systemBinary = process.env.MONGOMS_SYSTEM_BINARY ?? WINDOWS_DEFAULTS.find((p) => existsSync(p));
  const replSet = await MongoMemoryReplSet.create({
    binary: systemBinary ? { systemBinary } : undefined,
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
  await replSet.waitUntilRunning();
  const uri = replSet.getUri("artbid_test");

  // Safety net: refuse to run against anything but the local throw-away server.
  if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(uri)) throw new Error(`Refusing to test against ${uri}`);

  // Must be set BEFORE src/config/env.ts is imported (process.loadEnvFile never overrides existing variables).
  process.env.MONGODB_URI = uri;
  process.env.JWT_SECRET ??= "test_secret_for_part3_only";
  process.env.CLIENT_URL ??= "http://localhost:5173";
  return { replSet, uri };
}
