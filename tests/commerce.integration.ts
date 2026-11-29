import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { test } from "node:test";
import { db } from "../apps/api/src/http";

const exec = promisify(execFile);
test("commerce intake survives worker termination and Shopify recovery", async () => {
  // Crash tests must own every consumer. Production-style API/browser tests
  // run a worker on the main verification database at the same time.
  const name = "pqerp_m7_test_" + randomUUID().replaceAll("-", "");
  const target = new URL(process.env.DATABASE_URL!);
  target.pathname = "/" + name;
  await db.$executeRawUnsafe('CREATE DATABASE "' + name + '"');
  try {
    const env = { ...process.env, DATABASE_URL: target.href };
    await exec(
      process.execPath,
      [
        "node_modules/prisma/build/index.js",
        "migrate",
        "deploy",
        "--schema",
        "apps/api/prisma/schema.prisma",
      ],
      { env },
    );
    await exec(
      process.execPath,
      ["--import", "tsx", "--test", "tests/fixtures/commerce-cases.ts"],
      { env },
    ).catch((error) => {
      throw new Error(error.stdout + "\n" + error.stderr);
    });
  } finally {
    await db.$executeRawUnsafe('DROP DATABASE "' + name + '"');
    await db.$disconnect();
  }
});
