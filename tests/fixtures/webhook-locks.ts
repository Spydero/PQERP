import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import express from "express";
import { Prisma } from "@prisma/client";
import { db, Problem } from "../../apps/api/src/domain";
import { hooks } from "../../apps/api/src/modules/commerce/routes";

test("reject invalid deliveries before locking and check current authority after waiting", async (t) => {
  const actorId = randomUUID();
  const org = await db.organization.create({
    data: {
      name: "Admission",
      currency: "INR",
      timezone: "UTC",
      members: {
        create: {
          role: "Owner",
          user: {
            create: {
              id: actorId,
              name: "Owner",
              email: actorId + "@example.test",
            },
          },
        },
      },
    },
  });
  const make = (kind: string) =>
    db.commerceConnection.create({
      data: {
        orgId: org.id,
        actorId,
        name: randomUUID(),
        kind,
        cutover: new Date(0),
      },
    });
  const a = await make("Custom"),
    b = await make("Custom"),
    woo = await make("WooCommerce");
  const server = express()
    .use(hooks)
    .use(((e, _req, res, _next) =>
      res.sendStatus(
        e instanceof Problem
          ? e.status
          : e instanceof Prisma.PrismaClientKnownRequestError &&
              e.code === "P2025"
            ? 404
            : (e.status ?? 500),
      )) as express.ErrorRequestHandler)
    .listen(0, "127.0.0.1");
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await db.$disconnect();
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = "http://127.0.0.1:" + address.port + "/";
  const body = JSON.stringify({
    version: "1",
    orderId: "1",
    customer: "buyer",
    currency: "INR",
    state: "open",
    paid: false,
    basis: "Exclusive",
    shipping: "0",
    discount: "0",
    tax: "0",
    total: "1",
    lines: [
      {
        id: "1",
        location: "Main",
        sku: "A",
        unit: "each",
        quantity: 1,
        price: "1",
      },
    ],
  });
  const sign = (c: typeof a, raw: string) => {
    const key = createHmac("sha256", process.env.BETTER_AUTH_SECRET!)
      .update("pqerp-commerce-v1:" + c.id + ":" + c.nonce)
      .digest("hex");
    return createHmac("sha256", key).update(raw).digest("base64");
  };
  const send = (c: typeof a, raw = body, signature = sign(c, raw)) =>
    fetch(base + c.id, {
      method: "POST",
      body: raw,
      signal: AbortSignal.timeout(4000),
      headers: {
        "Content-Type": "application/json",
        ...(c.kind === "WooCommerce"
          ? {
              "X-WC-Webhook-Signature": signature,
              "X-WC-Webhook-Topic": "order.created",
            }
          : { "X-PQERP-Signature": signature }),
      },
    });
  const ping = (raw: string) =>
    fetch(base + woo.id, {
      method: "POST",
      body: raw,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(4000),
    });
  const count = () => db.commerceOrder.count({ where: { connectionId: a.id } });
  await db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "CommerceConnection" WHERE id=${a.id} OR id=${woo.id} FOR UPDATE`;
      // Both responses must arrive before this transaction releases its locks.
      assert.equal((await send(a, body + " ", sign(a, body))).status, 401);
      assert.equal((await send(a, body, "")).status, 401);
      assert.equal((await ping("webhook_id=42")).status, 200);
      assert.equal((await ping("webhook_id=42&order=1")).status, 415);
      assert.equal((await send(b)).status, 202);
    },
    { timeout: 10000 },
  );
  assert.equal((await send(a, "{")).status, 422);
  assert.equal((await send(a, "x".repeat(2 * 1024 * 1024 + 1))).status, 413);
  assert.equal(await count(), 0);
  assert.equal(
    await db.commerceOrder.count({ where: { connectionId: woo.id } }),
    0,
  );
  const native = JSON.stringify({
    id: 1,
    customer_id: 0,
    status: "processing",
    currency: "INR",
    shipping_total: "0",
    discount_total: "0",
    total_tax: "0",
    total: "1",
    line_items: [{ id: 1, sku: "A", quantity: 1, subtotal: "1" }],
  });
  assert.equal((await send(woo, native, "wrong")).status, 401);
  assert.equal((await send(woo, native)).status, 202);

  // Observe a real waiter before committing each settings change. A sleep alone
  // could accidentally test a request that started after the change.
  async function race(
    change: { nonce?: string; enabled?: boolean; kind?: string } | "remove",
    expected: number,
    sender = a,
  ) {
    let pending!: Promise<Response>;
    await db.$transaction(async (tx) => {
      if (change === "remove")
        await tx.commerceConnection.delete({ where: { id: sender.id } });
      else
        await tx.commerceConnection.update({
          where: { id: sender.id },
          data: change,
        });
      pending = send(sender);
      for (let i = 0; i < 100; i++) {
        const waiting = await tx.$queryRaw<{ pid: number }[]>`
          SELECT pid FROM pg_stat_activity WHERE datname=current_database()
          AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`;
        if (waiting.length) return;
        await delay(20);
      }
      assert.fail("Authenticated request never waited for the connection lock");
    });
    assert.equal((await pending).status, expected);
    assert.equal(
      await db.commerceOrder.count({ where: { connectionId: sender.id } }),
      0,
    );
  }
  await race({ enabled: false }, 403);
  await db.commerceConnection.update({
    where: { id: a.id },
    data: { enabled: true },
  });
  await race({ kind: "WooCommerce" }, 403);
  await db.commerceConnection.update({
    where: { id: a.id },
    data: { kind: "Custom" },
  });
  await race({ nonce: randomUUID() }, 401);
  const current = await db.commerceConnection.findUniqueOrThrow({
    where: { id: a.id },
  });
  const replies = await Promise.all([send(current), send(current)]);
  for (const reply of replies) assert.equal(reply.status, 202);
  assert.deepEqual(await replies[0].json(), await replies[1].json());
  assert.equal(await count(), 1);

  // Unknown senders retain the normal missing-record response.
  const removed = await make("Custom");
  await race("remove", 404, removed);
  assert.equal((await send(removed)).status, 404);
});
