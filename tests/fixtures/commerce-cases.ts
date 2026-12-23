import { simulateShop } from "./shopify-simulator";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { after, test } from "node:test";
import express from "express";
import { fork } from "node:child_process";
import { once } from "node:events";
import { db, Problem } from "../../apps/api/src/domain";
import { commerce, hooks } from "../../apps/api/src/modules/commerce/routes";
import {
  connection,
  processOrder,
} from "../../apps/api/src/modules/commerce/models/intake";
import { allocate, ship } from "../../apps/api/src/modules/sales/models/orders";
after(() => db.$disconnect());

test("Shopify simulator: restart, cutover, paginated recovery and changed dispatch", async () => {
  const actor = await db.user.create({
    data: {
      id: randomUUID(),
      name: "Commerce verifier",
      email: randomUUID() + "@example.test",
    },
  });
  const org = await db.organization.create({
    data: {
      name: "Commerce fixture",
      currency: "INR",
      timezone: "UTC",
      members: { create: { role: "Owner", userId: actor.id } },
      warehouses: { create: { name: "Main" } },
    },
    include: { warehouses: true },
  });
  const shop = randomUUID() + ".myshopify.com",
    secret = randomUUID(),
    orgId = org.id;
  const customer = await db.customer.create({
    data: { orgId, name: "Fixture buyer" },
  });
  const product = await db.product.create({ data: { orgId, name: "Mug" } });
  const sku = await db.sku.create({
    data: { orgId, productId: product.id, code: "MUG" },
  });
  const T = "2026-11-29T00:00:00Z";
  process.env.PQERP_SHOPIFY_INSTALLATIONS = JSON.stringify({
    [shop]: { orgId, shopId: "19", secret, token: "test-only" },
  });
  const { nodes, fault, restore } = simulateShop(shop);
  const app = express();
  const lostReply = Promise.withResolvers<() => void>();
  app.use((req, res, next) => {
    if (req.get("x-test-lose-reply") === "yes") {
      res.json = () => {
        lostReply.resolve(() => res.destroy());
        return res;
      };
    }
    next();
  });
  app.use("/api/webhooks/v1/orders", hooks);
  app.use(express.json());
  app.use((_, res, next) => {
    res.locals.userId = actor.id;
    next();
  });
  app.use("/api/sales", commerce);
  app.use(((e: Error, _req: any, res: any, _next: any) =>
    res
      .status(e instanceof Problem ? e.status : 500)
      .json({ error: e.message })) as express.ErrorRequestHandler);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const url =
    "http://127.0.0.1:" + (server.address() as { port: number }).port + "/api";
  const post = (
    path: string,
    body: unknown,
    headers: Record<string, string> = {},
  ) =>
    fetch(url + path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Organization": orgId,
        ...headers,
      },
      body: JSON.stringify(body),
    });
  const action = async (path: string, body: unknown) => {
    const res = await post(path, body);
    assert.equal(res.status, 200, await res.clone().text());
    return res.json();
  };
  try {
    const c = await action("/sales/intake", {
      name: "Pilot shop",
      kind: "Shopify",
      shop,
      cutover: T,
    });
    const custom = await action("/sales/intake", {
      name: "Independent store",
      kind: "Custom",
      cutover: T,
    });
    const base = "/sales/intake/" + c.id;
    for (const id of [c.id, custom.id])
      for (const [kind, external, target] of [
        ["Customer", "buyer", customer.id],
        ["SKU", "MUG", sku.id],
        ["Warehouse", "Main", org.warehouses[0].id],
      ])
        await action("/sales/intake/" + id + "/mapping", {
          kind,
          external,
          target,
        });
    const deliver = (id: string, domain = shop, key = secret) => {
      const payload = { admin_graphql_api_id: "gid://shopify/Order/" + id };
      return post("/webhooks/v1/orders/" + c.id, payload, {
        "X-Shopify-Shop-Domain": domain,
        "X-Shopify-Topic": "orders/create",
        "X-Shopify-Hmac-Sha256": createHmac("sha256", key)
          .update(JSON.stringify(payload))
          .digest("base64"),
      });
    };
    const read = (id: string, conn = c.id) =>
      db.commerceOrder.findUniqueOrThrow({
        where: { connectionId_external: { connectionId: conn, external: id } },
      });
    const run = (id: string, conn = c.id, interrupt = false) =>
      db.$transaction(async (tx) => {
        const locked = await connection(tx, conn);
        await processOrder(
          tx,
          locked,
          await tx.commerceOrder.findUniqueOrThrow({
            where: {
              connectionId_external: { connectionId: conn, external: id },
            },
          }),
        );
        if (interrupt) throw Error("interrupted transaction");
      });
    assert.equal((await deliver("42", "other.myshopify.com")).status, 403);
    assert.equal((await deliver("42", shop, "bad")).status, 401);
    assert.equal(await db.salesOrder.count({ where: { orgId } }), 0);
    for (const id of ["41", "42", "42"])
      assert.equal((await deliver(id)).status, 202);
    assert.equal((await read("42")).draftId, null);
    await run("41");
    assert.match((await read("41")).reason, /Before cutover/);
    await assert.rejects(run("42", c.id, true), /interrupted/);
    assert.equal(await db.salesLine.count({ where: { orgId } }), 0);
    await run("42");
    const draft = (await read("42")).draftId!;
    const payload = {
      version: "1",
      orderId: "42",
      createdAt: T,
      customer: "buyer",
      currency: "INR",
      state: "open",
      paid: true,
      basis: "Exclusive",
      discount: "0",
      shipping: "0",
      tax: "0",
      total: "875",
      lines: [
        {
          id: "line",
          location: "Main",
          sku: "MUG",
          unit: "each",
          quantity: 5,
          price: "175",
        },
      ],
    };
    const signed = {
      "X-PQERP-Signature": createHmac("sha256", custom.credential)
        .update(JSON.stringify(payload))
        .digest("base64"),
    };
    // Hold the HTTP response on the server until the committed worker has died.
    const rejection = assert.rejects(
      post("/webhooks/v1/orders/" + custom.id, payload, {
        ...signed,
        "x-test-lose-reply": "yes",
      }),
    );
    const dropResponse = await lostReply.promise;
    for (const point of ["before-create", "before-commit", "committed"]) {
      const child = fork(
        "tests/fixtures/intake-worker.ts",
        [custom.id, "42", point],
        {
          execArgv: ["--import", "tsx"],
          stdio: ["ignore", "ignore", "inherit", "ipc"],
        },
      );
      const stopped = once(child, "exit");
      try {
        const reached = await Promise.race([
          once(child, "message"),
          stopped.then(() => {
            throw Error("Worker exited prematurely");
          }),
        ]);
        assert.deepEqual(reached[0], { at: point });
      } finally {
        child.kill("SIGKILL");
        await stopped;
      }
      assert.equal(
        !!(await read("42", custom.id)).draftId,
        point === "committed",
      );
    }
    dropResponse();
    await rejection;
    const firstDraft = (await read("42", custom.id)).draftId;
    assert.equal(
      (await post("/webhooks/v1/orders/" + custom.id, payload, signed)).status,
      202,
    );
    await run("42", custom.id);
    assert.equal((await read("42", custom.id)).draftId, firstDraft);
    assert.notEqual(firstDraft, draft);
    await action(base + "/recover", {});
    fault.failPage = true;
    assert.equal((await post(base + "/recover", {})).status, 503);
    assert.equal(
      (await db.commerceConnection.findUniqueOrThrow({ where: { id: c.id } }))
        .cursor,
      "1",
    );
    fault.failPage = false;
    await action(base + "/recover", {});
    await action(base + "/recover", {});
    const completed = await db.commerceConnection.findUniqueOrThrow({
      where: { id: c.id },
    });
    assert.ok(completed.checkpoint);
    assert.equal(completed.cursor, null);
    await run("43");
    const recovered = await read("43");
    assert.ok(recovered.draftId);
    await Promise.all([
      deliver("43"),
      action(base + "/orders/" + recovered.id + "/action", {
        action: "replay",
      }),
    ]);
    await Promise.all([run("43"), run("43")]);
    assert.equal((await read("43")).draftId, recovered.draftId);
    await run("42");
    assert.equal((await read("42")).draftId, draft);
    for (const [id, state] of [
      ["42", "cancelled"],
      ["43", "changed"],
      ["41", "fulfilled"],
    ]) {
      const n = nodes.find((n) => n.id.endsWith("/" + id))!;
      if (state === "changed") {
        n.edited = true;
        n.lineItems.nodes[0].currentQuantity = 4;
        n.currentTotalPriceSet.shopMoney.amount = "700";
      }
      if (state === "fulfilled") n.displayFulfillmentStatus = "FULFILLED";
      if (state === "cancelled") n.cancelledAt = T;
    }
    for (let i = 0; i < 3; i++) await action(base + "/recover", {});
    for (const n of nodes) {
      n.edited = false;
      n.lineItems.nodes[0].currentQuantity = 5;
      n.currentTotalPriceSet.shopMoney.amount = "875";
      n.cancelledAt = null;
      n.displayFulfillmentStatus = "UNFULFILLED";
    }
    await deliver("43");
    await run("43");
    await deliver("42");
    await run("42");
    for (const id of ["41", "42", "43"])
      assert.equal((await read(id)).conflict, true);
    const ctx = { orgId, userId: actor.id, role: "Owner" as const };
    await assert.rejects(
      db.$transaction((tx) => allocate({ ...ctx, tx }, draft, true, 1)),
      /source order/,
    );
    await assert.rejects(
      db.$transaction((tx) =>
        ship({ ...ctx, tx }, draft, {
          requestId: randomUUID(),
          reference: "Hold",
          effective: new Date(),
          lines: [],
        }),
      ),
      /source order/,
    );
    assert.equal(await db.salesOrder.count({ where: { orgId } }), 3);
    const lines = await db.salesLine.findMany({ where: { orgId } });
    assert.equal(lines.length, 3);
    assert.ok(
      lines.every(
        (l) =>
          l.externalLineId === "line" &&
          l.ordered === 5 &&
          !l.shipped &&
          !l.reserved,
      ),
    );
    for (const model of [
      db.shipment,
      db.financeDocument,
      db.cashEntry,
    ] as const)
      assert.equal(await (model.count as Function)({ where: { orgId } }), 0);
    const uninstall = { id: 19, myshopify_domain: shop };
    assert.equal(
      (
        await post("/webhooks/v1/orders/" + c.id, uninstall, {
          "X-Shopify-Shop-Domain": shop,
          "X-Shopify-Topic": "app/uninstalled",
          "X-Shopify-Hmac-Sha256": createHmac("sha256", secret)
            .update(JSON.stringify(uninstall))
            .digest("base64"),
        })
      ).status,
      202,
    );
    assert.equal((await deliver("42")).status, 403);
  } finally {
    restore();
    server.closeAllConnections();
    server.close();
  }
});
