import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { test } from "node:test";
import { db } from "../apps/api/src/domain";

const exec = promisify(execFile);
test("commerce recovery and webhook admission run in a disposable database", async () => {
  // Crash tests must own every consumer. Production-style API/browser tests
  // run a worker on the main verification database at the same time.
  const name = "pqerp_m7_test_" + randomUUID().replaceAll("-", "");
  const target = new URL(process.env.DATABASE_URL!);
  target.pathname = "/" + name;
  await db.$executeRawUnsafe('CREATE DATABASE "' + name + '"');
  try {
    // A nested Node test runner can silently skip fixture files when it
    // inherits the parent runner's child-process marker.
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      DATABASE_URL: target.href,
    };
    delete env.NODE_TEST_CONTEXT;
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
    const { stdout } = await exec(
      process.execPath,
      [
        "--import",
        "tsx",
        "--test",
        "--test-concurrency=1",
        "--test-reporter=tap",
        "tests/fixtures/commerce-cases.ts",
        "tests/fixtures/webhook-locks.ts",
      ],
      { env },
    ).catch((error) => {
      throw new Error(error.stdout + "\n" + error.stderr);
    });
    // A skipped nested runner can exit successfully without executing tests.
    assert.match(stdout, /^ok [0-9]+ - Shopify simulator:/m);
    assert.match(
      stdout,
      /^ok [0-9]+ - reject invalid deliveries before locking/m,
    );
    console.log(stdout);
  } finally {
    await db.$executeRawUnsafe('DROP DATABASE "' + name + '"');
    await db.$disconnect();
  }
});
