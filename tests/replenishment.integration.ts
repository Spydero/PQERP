import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { db, type Context } from "../apps/api/src/domain";
import {
  planningRows,
  savePolicy,
} from "../apps/api/src/modules/replenishment/models/planning";
import { requirePlanning } from "../apps/api/src/modules/replenishment/models/access";

after(() => db.$disconnect());

async function fixture() {
  const userId = randomUUID();
  await db.user.create({
    data: { id: userId, name: "Buyer", email: userId + "@example.test" },
  });
  const org = await db.organization.create({
    data: {
      name: "Planning",
      currency: "INR",
      timezone: "UTC",
      warehouses: { create: [{ name: "Main" }, { name: "East" }] },
    },
    include: { warehouses: true },
  });
  const orgId = org.id;
  const product = await db.product.create({ data: { orgId, name: "Mug" } });
  const sku = await db.sku.create({
    data: { orgId, productId: product.id, code: "MUG" },
  });
  const supplier = await db.supplier.create({
    data: { orgId, name: "Vendor" },
  });
  const run = <T>(fn: (ctx: Context) => Promise<T>) =>
    db.$transaction((tx) => fn({ tx, orgId, userId, role: "Owner" }));
  return {
    run,
    orgId,
    userId,
    skuId: sku.id,
    warehouseId: org.warehouses[0].id,
    supplierId: supplier.id,
  };
}

test("policies start disabled, isolate pairs and tenants, preserve revisions and audit once", async () => {
  const a = await fixture(),
    b = await fixture();
  const read = () => a.run((ctx) => planningRows(ctx, {}));
  assert.deepEqual(
    (await read()).map((r) => r.policy.kind),
    ["disabled", "disabled"],
  );
  const input = {
    warehouseId: a.warehouseId,
    skuId: a.skuId,
    revision: 0,
    policy: { kind: "target", reorderLevel: 20, target: 50 },
  };
  await Promise.all([1, 2].map(() => a.run((ctx) => savePolicy(ctx, input))));
  assert.equal(
    await db.audit.count({
      where: { orgId: a.orgId, action: "replenishment.policy" },
    }),
    1,
  );
  await assert.rejects(
    a.run((ctx) => savePolicy(ctx, { ...input, policy: { kind: "disabled" } })),
    /changed/,
  );
  await assert.rejects(b.run((ctx) => savePolicy(ctx, input)));
  assert.ok(
    (await b.run((ctx) => planningRows(ctx, {}))).every((r) => !r.coverage),
  );
  const rows = await read();
  assert.equal(
    rows.find((r) => r.warehouseId === a.warehouseId)?.coverage?.required,
    50,
  );
  assert.equal(
    rows.find((r) => r.warehouseId !== a.warehouseId)?.coverage,
    null,
  );
  await a.run((ctx) =>
    savePolicy(ctx, { ...input, revision: 1, policy: { kind: "disabled" } }),
  );
  assert.ok((await read()).every((r) => !r.coverage));
});

test("combined evidence requires all source grants, with separate policy and draft actions", async () => {
  const a = await fixture();
  await a.run(async (ctx) => {
    const views = ["inventory.view", "sales.view", "purchasing.view"];
    for (const missing of views)
      assert.throws(
        () =>
          requirePlanning({
            ...ctx,
            customRights: views.filter((v) => v !== missing),
          }),
        /denied/,
      );
    const reader = { ...ctx, customRights: views };
    requirePlanning(reader);
    assert.throws(() => requirePlanning(reader, "policy"), /denied/);
    assert.throws(() => requirePlanning(reader, "convert"), /denied/);
    requirePlanning(
      { ...reader, customRights: [...views, "purchasing.draft"] },
      "convert",
    );
    requirePlanning(
      { ...reader, customRights: [...views, "inventory.stockControl"] },
      "policy",
    );
    assert.throws(
      () => requirePlanning({ ...ctx, role: "Operator" }, "policy"),
      /denied/,
    );
  });
});

import {
  convert,
  settings,
  workspace,
} from "../apps/api/src/modules/replenishment/models/procurement";

async function buyer() {
  const a = await fixture();
  const { warehouseId, skuId, supplierId } = a;
  await a.run((ctx) =>
    savePolicy(ctx, {
      warehouseId,
      skuId,
      revision: 0,
      policy: { kind: "target", reorderLevel: 20, target: 50 },
    }),
  );
  const read = () => a.run((ctx) => workspace(ctx));
  const select = async () => {
    const row = (await read()).rows.find((r) => r.warehouseId === warehouseId)!;
    return {
      key: row.key,
      version: row.version,
      supplierId,
      reference: "PO-1",
      quantity: 30,
      price: "12.50",
      reason: "",
      reviewed: false,
    };
  };
  const send = (lines: unknown[], requestId = randomUUID()) =>
    a.run((ctx) => convert(ctx, { requestId, lines }));
  return { ...a, read, select, send };
}

test("concurrent buyers, identical replay, overlap review and supplier exceptions", async () => {
  const a = await buyer(),
    { supplierId, skuId } = a;
  const line = await a.select(),
    requestId = randomUUID();
  const results = await Promise.allSettled([
    a.send([line], requestId),
    a.send([{ ...line, reference: "PO-2" }]),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const winner = results[0];
  if (winner.status === "fulfilled") {
    assert.deepEqual(await a.send([line], requestId), winner.value);
    await assert.rejects(
      a.send([{ ...line, quantity: 31 }], requestId),
      /different details/,
    );
  }
  assert.equal(await db.purchaseOrder.count({ where: { orgId: a.orgId } }), 1);
  await a.run((ctx) =>
    settings(ctx, {
      supplierId,
      skuId,
      minimum: 31,
      multiple: 6,
      previous: { minimum: 0, multiple: 1 },
    }),
  );
  const next = { ...(await a.select()), reference: "PO-3" };
  await assert.rejects(a.send([next]), /Review existing drafts/);
  await assert.rejects(a.send([{ ...next, reviewed: true }]), /reason/);
  const reviewed = {
    ...next,
    reviewed: true,
    reason: "Small remaining requirement",
  };
  const id = randomUUID(),
    result = await a.send([reviewed], id);
  assert.deepEqual(await a.send([reviewed], id), result);
  assert.equal(
    await db.audit.count({
      where: { orgId: a.orgId, action: "replenishment.purchase" },
    }),
    2,
  );
  assert.equal(
    await db.purchaseOrder.count({
      where: { orgId: a.orgId, confirmedAt: null },
    }),
    2,
  );
});

test("second group failure rolls back all drafts and allows a corrected submission", async () => {
  const a = await buyer();
  const other = (await a.read()).rows.find(
    (r) => r.warehouseId !== a.warehouseId,
  )!;
  await a.run((ctx) =>
    savePolicy(ctx, {
      warehouseId: other.warehouseId,
      skuId: a.skuId,
      revision: 0,
      policy: { kind: "fixed", reorderLevel: 1, quantity: 2 },
    }),
  );
  const row = (await a.read()).rows.find((r) => r.key === other.key)!;
  const first = await a.select(),
    second = { ...first, key: row.key, version: row.version };
  const id = randomUUID();
  await assert.rejects(a.send([first, second], id));
  assert.equal(await db.purchaseOrder.count({ where: { orgId: a.orgId } }), 0);
  assert.equal(
    await db.planningSubmission.count({ where: { orgId: a.orgId } }),
    0,
  );
  await a.send([first, { ...second, reference: "PO-2" }], id);
  assert.equal(await db.purchaseOrder.count({ where: { orgId: a.orgId } }), 2);
});

test("a changed policy invalidates an old selection before any draft is created", async () => {
  const a = await buyer();
  const line = await a.select();
  await a.run((ctx) =>
    savePolicy(ctx, {
      warehouseId: a.warehouseId,
      skuId: a.skuId,
      revision: 1,
      policy: { kind: "target", reorderLevel: 20, target: 60 },
    }),
  );
  await assert.rejects(a.send([line]), /evidence changed/);
  assert.equal(await db.purchaseOrder.count({ where: { orgId: a.orgId } }), 0);
});

test("51 lines require manual reduction and 50 become one native draft", async () => {
  const a = await buyer();
  const product = await db.product.findFirstOrThrow({
    where: { orgId: a.orgId },
  });
  for (let i = 0; i < 50; i++) {
    const sku = await db.sku.create({
      data: { orgId: a.orgId, productId: product.id, code: "EXTRA-" + i },
    });
    await a.run((ctx) =>
      savePolicy(ctx, {
        warehouseId: a.warehouseId,
        skuId: sku.id,
        revision: 0,
        policy: { kind: "target", reorderLevel: 20, target: 50 },
      }),
    );
  }
  const template = await a.select();
  const lines = (await a.read()).rows
    .filter((r) => r.coverage?.required)
    .map((r) => ({ ...template, key: r.key, version: r.version }));
  await assert.rejects(a.send(lines), /50 lines/);
  assert.equal(await db.purchaseOrder.count({ where: { orgId: a.orgId } }), 0);
  await a.send(lines.slice(0, 50));
  assert.equal(await db.purchaseOrder.count({ where: { orgId: a.orgId } }), 1);
  assert.equal(await db.purchaseLine.count({ where: { orgId: a.orgId } }), 50);
});
