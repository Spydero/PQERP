import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { db } from "../apps/api/src/domain";
import { valuation } from "../apps/api/src/modules/valuation/models/report";
after(() => db.$disconnect());

test("legacy opening with absent cost blocks sign-off and identifies the original database entry", async () => {
  const userId = randomUUID();
  const org = await db.organization.create({
    data: {
      name: "Legacy M5 fixture",
      currency: "INR",
      timezone: "Asia/Kolkata",
      warehouses: { create: { name: "Inactive depot", active: false } },
      members: {
        create: {
          role: "Owner",
          user: {
            create: {
              id: userId,
              email: userId + "@example.test",
              name: "Finance",
            },
          },
        },
      },
    },
    include: { warehouses: true },
  });
  const product = await db.product.create({
    data: { orgId: org.id, name: "Legacy mug" },
  });
  const item = await db.sku.create({
    data: { orgId: org.id, code: "LEGACY", productId: product.id },
  });
  const warehouseId = org.warehouses[0].id;
  const opening = await db.stockEntry.create({
    data: {
      orgId: org.id,
      warehouseId,
      skuId: item.id,
      kind: "OPENING",
      unit: "each",
      quantity: 4,
      actorId: userId,
      effective: new Date("2020-11-01"),
      requestId: randomUUID(),
      payloadHash: "legacy",
      reason: "Imported opening",
      movements: { create: { warehouseId, quantity: 4, postingOrder: null } },
    },
  });
  const query = { through: "2020-11-30", evidenceAt: new Date().toISOString() };
  const run = (version?: string) =>
    db.$transaction((tx) =>
      valuation({ tx, orgId: org.id, userId, role: "Owner" }, query, version),
    );
  const preview = await run();
  assert(preview.notices.some((n) => n.sourceId === opening.id && n.blocking));
  await assert.rejects(run(preview.version), /Supply documented cost/);
  assert.equal(await db.valuationClose.count({ where: { orgId: org.id } }), 0);
});
