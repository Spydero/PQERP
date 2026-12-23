import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { db, type Context } from "../apps/api/src/domain";
import { comparison } from "../apps/api/src/modules/commerce/models/comparison";
import { sealInstallation, wooTransport, saveReadAccess, readInstallation } from "../apps/api/src/modules/commerce/models/woo-installation";
import { queueScan, scanOnce } from "../apps/api/src/modules/commerce/models/scan";
import { accept, processOrder } from "../apps/api/src/modules/commerce/models/intake";
import { wooOrder } from "../apps/api/src/modules/commerce/models/woocommerce";
import { allocate, cancel } from "../apps/api/src/modules/sales/models/orders";
import {
  commerceDemand,
  commerceAmounts,
  commerceStock,
} from "../apps/api/src/modules/reports/models/commerce";

test("WooCommerce comparison resumes and reconciles late delivery without posting", async (t) => {
  const user = await db.user.create({
    data: {
      id: randomUUID(),
      name: "Verifier",
      email: randomUUID() + "@example.test",
    },
  });
  const org = await db.organization.create({
    data: {
      name: "Comparison fixture",
      currency: "INR",
      timezone: "UTC",
      warehouses: { create: { name: "Main" } },
      members: { create: { userId: user.id, role: "Owner" } },
    },
    include: { warehouses: true },
  });
  const orgId = org.id,
    warehouseId = org.warehouses[0].id;
  const ctx: Context = { orgId, tx: db, userId: user.id, role: "Owner" };
  const sku = await db.sku.create({
    data: { code: "MUG", product: { create: { orgId, name: "Mug" } } },
  });
  await db.receipt.create({
    data: {
      orgId,
      warehouseId,
      skuId: sku.id,
      unit: "each",
      currency: "INR",
      cost: 1,
      quantity: 7,
      received: new Date(),
      postedAt: new Date(),
      creatorId: user.id,
      reference: "Opening",
      movement: { create: { quantity: 7 } },
    },
  });
  const c = await db.commerceConnection.create({
    data: {
      name: "Shop",
      orgId,
      actorId: user.id,
      kind: "WooCommerce",
      cutover: new Date("2020-01-01"),
      defaultWarehouseId: warehouseId,
    },
  });
  const cfg = {
    orgId,
    url: "https://fixture.invalid",
    key: "ck_" + "a".repeat(40),
    secret: "cs_" + "b".repeat(40),
    comparableWarehouseId: warehouseId,
  };
  t.after(async () => {
    await db.commerceConnection.update({where:{id:c.id}, data:{wooReadAccess:null}});
    await db.$disconnect();
  });
  const raw = {
    id: 42,
    customer_id: 1,
    status: "processing",
    currency: "INR",
    billing: { first_name: "Test" },
    date_created_gmt: "2020-01-02T00:00:00",
    date_modified_gmt: "2020-01-02T00:00:00",
    date_paid_gmt: null,
    shipping_total: "0",
    discount_total: "0",
    total_tax: "0",
    total: "500",
    line_items: [{ id: 101, sku: "MUG", quantity: 5, subtotal: "500" }],
  };
  let fail = true;
  const pages: string[] = [];
  t.mock.method(wooTransport, "read", async (url: URL) => {
    assert.equal(url.origin, cfg.url);
    const page = url.searchParams.get("page");
    const resource = url.pathname.split("/").pop();
    if (url.searchParams.get("_fields") === "id") return Response.json([{id:42}]);
    pages.push(resource + ":" + page);
    if (resource === "orders" && page === "2" && fail)
      return new Response("", { status: 503 });
    const data =
      resource === "orders"
        ? page === "1"
          ? [raw]
          : []
        : resource === "products"
          ? [
              {
                id: 70,
                type: "variable",
                sku: "PARENT",
                stock_quantity: null,
                manage_stock: false,
              },
            ]
          : [
              {
                id: 72,
                sku: "MUG",
                type: "simple",
                manage_stock: true,
                stock_quantity: 8,
                backorders: "no",
              },
            ];
    return Response.json(data, {
      headers: { "x-wp-totalpages": resource === "orders" ? "2" : "1" },
    });
  });
  await db.$transaction(tx => saveReadAccess({...ctx,tx},c,cfg));
  const stored = await db.commerceConnection.findUniqueOrThrow({where:{id:c.id}});
  assert.ok(stored.wooReadAccess && !stored.wooReadAccess.includes(cfg.secret));
  assert.equal(readInstallation(stored)?.key,cfg.key);
  assert.throws(() => readInstallation({...stored,id:randomUUID()}));
  const trigger = () =>
    db.$transaction((tx) => queueScan(tx, orgId, c.id, true));
  const findings = () => comparison(ctx, c.id);
  await Promise.all([trigger(), trigger()]);
  await scanOnce();
  await scanOnce();
  assert.match((await findings()).failure!, /503/);
  fail = false;
  await trigger();
  await scanOnce();
  await scanOnce();
  await scanOnce();
  assert.deepEqual(pages, [
    "orders:1",
    "orders:2",
    "orders:2",
    "products:1",
    "variations:1",
  ]);
  assert.equal(await db.salesOrder.count({ where: { orgId } }), 0);
  assert.equal((await findings()).findings[0].detail, "Missing delivery");
  const original = wooOrder(raw);
  await db.$transaction(async (tx) => {
    const row = await accept(tx, c, "42", original, "Webhook", "Late delivery");
    await processOrder(tx, c, row);
  });
  assert.deepEqual((await findings()).findings, []);
  assert.equal((await findings()).history[0].observations.length, 2);
  const order = await db.salesOrder.findFirstOrThrow({
    where: { orgId },
    include: { lines: true },
  });
  assert.equal((await commerceDemand(ctx, {})).rows[0].cells.pending, 5);
  const amounts = async () => (await commerceAmounts(ctx, {})).rows[0].cells;
  assert.equal((await amounts()).collected, "0.00");
  assert.equal((await amounts()).ordered, "500.00");
  assert.equal((await commerceStock(ctx, {})).rows[0].cells.difference, 1);
  await db.commerceConnection.update({where:{id:c.id},data:{wooReadAccess:sealInstallation(c,{...cfg,comparableWarehouseId:"unverified"})}});
  assert.equal((await commerceStock(ctx, {})).rows[0].cells.difference, null);
  await db.commerceConnection.update({where:{id:c.id},data:{wooReadAccess:sealInstallation(c,cfg)}});
  await assert.rejects(comparison({ ...ctx, orgId: "other" }, c.id));
  for (const report of [commerceStock, commerceAmounts])
    await assert.rejects(
      report({ ...ctx, customRights: ["finance.view", "inventory.view"] }, {}),
      /Sales report access/,
    );
  await db.$transaction((tx) =>
    allocate({ ...ctx, tx }, order.id, true, order.revision),
  );
  const demand = async () =>
    (await commerceDemand(ctx, { store: "Shop", skuId: sku.id, warehouseId }))
      .rows[0].cells;
  assert.equal((await demand()).pending, 0);
  assert.equal((await demand()).confirmed, 5);
  raw.line_items[0].quantity = 3;
  raw.line_items[0].subtotal = "300";
  raw.total = "300";
  raw.date_modified_gmt = "2020-01-03T00:00:00";
  const rescan = async () => {
    await trigger();
    await scanOnce();
    await scanOnce();
    await scanOnce();
    await scanOnce();
  };
  await rescan();
  assert.ok(
    (await findings()).findings.some((f) =>
      f.detail.includes("store 3 · ERP 5"),
    ),
  );
  assert.equal((await demand()).reserved, 5);
  raw.date_modified_gmt = "2020-01-02T00:00:00";
  raw.line_items[0].quantity = 5;
  await rescan();
  assert.ok(
    (await findings()).findings.some((f) =>
      f.detail.includes("store 3 · ERP 5"),
    ),
  );
  const confirmed = await db.salesOrder.findUniqueOrThrow({
    where: { id: order.id },
  });
  await db.$transaction((tx) =>
    cancel({ ...ctx, tx }, order.id, {
      revision: confirmed.revision,
      reason: "Customer request",
      lines: [{ lineId: order.lines[0].id, quantity: 2 }],
    }),
  );
  assert.equal((await demand()).confirmed, 3);
  assert.equal((await demand()).cancelled, 2);
  assert.equal((await amounts()).cancelled, "200.00");
  const evidence = {
    orgId,
    currency: "INR",
    effective: new Date(),
    fingerprint: "fixture",
    input: {},
    snapshot: {},
    reference: "Fixture",
  };
  const invoice = await db.financeDocument.create({
    data: {
      ...evidence,
      requestId: randomUUID(),
      kind: "Invoice",
      postedAt: new Date(),
      orderId: order.id,
      amount: 300,
    },
  });
  for (const postedAt of [null, new Date()]) {
    const receipt = await db.financeDocument.create({
      data: {
        ...evidence,
        requestId: randomUUID(),
        kind: "Customer receipt",
        postedAt,
        amount: 120,
      },
    });
    await db.financePortion.create({
      data: {
        orgId,
        documentId: receipt.id,
        sourceId: invoice.id,
        amount: 120,
        quantity: 0,
        evidence: {},
      },
    });
  }
  assert.equal((await amounts()).collected, "120.00");
  assert.equal((await amounts()).invoiced, "300.00");
  assert.equal(await db.salesOrder.count({ where: { orgId } }), 1);
  assert.equal(
    (await commerceDemand(ctx, { store: "unknown" })).rows.length,
    0,
  );
});
