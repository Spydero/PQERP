import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { promisify } from "node:util";
import { PrismaClient } from "@prisma/client";

test("API blocks a partially migrated workspace and recovers when its database is repaired", { timeout: 45000 }, async () => {
  const owner = new PrismaClient();
  const name = "pqerp_readiness_" + randomUUID().replaceAll("-", "");
  const target = new URL(process.env.DATABASE_URL!);
  target.pathname = "/" + name;
  const env = { ...process.env, DATABASE_URL: target.href, PQERP_API_PORT: "0" };
  await owner.$executeRawUnsafe('CREATE DATABASE "' + name + '"');
  const fixture = new PrismaClient({ datasourceUrl: target.href });
  try {
    await promisify(execFile)(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy", "--schema", "apps/api/prisma/schema.prisma"], { env });
    // Customers and native Sales tables remain available, as on the affected demo.
    await fixture.$executeRawUnsafe('ALTER TABLE "CommerceOrder" RENAME TO "PendingCommerceOrder"');
    const child = spawn(process.execPath, ["--import", "tsx", "apps/api/src/server.ts"], { env, stdio: ["ignore","pipe","ignore"] });
    const exited = once(child, "exit");
    try {
      const lines = createInterface({ input: child.stdout });
      let base = "";
      for await (const line of lines) {
        const match = line.match(/PQERP API listening on port (\d+)/);
        if (match) { base = "http://127.0.0.1:" + match[1] + "/api"; break; }
      }
      assert.ok(base);
      for (const path of ["auth/get-session", "sales/orders", "sales/intake", "purchasing/orders", "finance/documents", "inventory/receipts", "webhooks/v1/orders/test"]) {
        const response = await fetch(base + "/" + path, { method: path.startsWith("webhooks") ? "POST" : "GET" });
        assert.equal(response.status, 503, path);
        assert.match((await response.json()).message, /migrations.*grants/);
      }
      await fixture.$executeRawUnsafe('ALTER TABLE "PendingCommerceOrder" RENAME TO "CommerceOrder"');
      for (let attempt = 0; attempt < 40; attempt++) {
        if ((await fetch(base + "/sales/orders")).status === 401) break;
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      assert.equal((await fetch(base + "/auth/get-session")).status, 200);
      assert.equal((await fetch(base + "/sales/orders")).status, 401);
    } finally {
      child.kill();
      await exited;
    }
  } finally {
    await fixture.$disconnect();
    await owner.$executeRawUnsafe('DROP DATABASE "' + name + '"');
    await owner.$disconnect();
  }
});
