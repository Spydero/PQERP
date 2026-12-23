import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, after } from "node:test";
import { db, type Context } from "../apps/api/src/domain";
import {
  businessDate,
  post,
  save,
} from "../apps/api/src/modules/inventory/models/receipts";

after(() => db.$disconnect());
test("business midnight uses the organization time zone", () => {
  assert.equal(
    businessDate(new Date("2026-11-23T18:45:00Z"), "Asia/Kolkata"),
    "2026-11-24",
  );
});
test("audit write failure rolls back movement and status before retry", async () => {
  const userId = randomUUID();
  const org = await db.organization.create({
    data: {
      name: "Rollback verification",
      currency: "INR",
      timezone: "Asia/Kolkata",
      members: {
        create: {
          role: "Owner",
          user: {
            create: {
              id: userId,
              email: userId + "@example.test",
              name: "Verifier",
            },
          },
        },
      },
      warehouses: { create: { name: "Main" } },
    },
    include: { warehouses: true },
  });
  const product = await db.product.create({
    data: { orgId: org.id, name: "Mug" },
  });
  const sku = await db.sku.create({
    data: { orgId: org.id, productId: product.id, code: "MUG" },
  });
  const actor = { orgId: org.id, userId, role: "Owner" as const };
  const draft = await db.$transaction((tx) =>
    save(
      { ...actor, tx },
      {
        skuId: sku.id,
        warehouseId: org.warehouses[0].id,
        quantity: 10,
        received: new Date("2020-01-01"),
        cost: "125.5",
        reference: "",
      },
    ),
  );
  // A missing actor violates the audit FK after the movement INSERT inside the same transaction.
  const attempt = (actorId: string) =>
    db.$transaction((tx) => {
      const ctx: Context = { ...actor, userId: actorId, tx };
      return post(ctx, draft.id, draft.revision);
    });
  await assert.rejects(attempt(randomUUID()), { code: "P2003" });
  assert.equal(
    (await db.receipt.findUniqueOrThrow({ where: { id: draft.id } })).postedAt,
    null,
  );
  assert.equal(await db.movement.count({ where: { receiptId: draft.id } }), 0);
  assert.equal(
    await db.audit.count({
      where: { receiptId: draft.id, action: "receipt.posted" },
    }),
    0,
  );
  const result = await attempt(userId);
  assert.equal(result.movement?.quantity, 10);
  assert.deepEqual(
    result.events.map((e) => e.action),
    ["receipt.created", "receipt.posted"],
  );
});

test("issue posting rolls back on an audit failure and can be retried", async () => {
  const { save: saveIssue, post: postIssue } = await import("../apps/api/src/modules/inventory/models/issues");
  const { ctx, fields } = await issueWorkspace();
  await db.$transaction(async (tx) => {
    const receipt = await save({ ...ctx, tx }, { ...fields, quantity: 10, received: historicalDate, cost: "100", reference: "" });
    await post({ ...ctx, tx }, receipt.id, receipt.revision);
  });
  const draft = await db.$transaction((tx) => saveIssue({ ...ctx, tx }, {
    ...fields, quantity: 3, issued: historicalDate, reason: "INTERNAL_USE", note: "",
  }));
  const attempt = (userId: string) => db.$transaction((tx) =>
    postIssue({ ...ctx, userId, tx }, draft.id, draft.revision),
  );
  await assert.rejects(attempt(randomUUID()), { code: "P2003" });
  const unchanged = await db.issue.findUniqueOrThrow({
    where: { id: draft.id }, include: { movement: true, events: true },
  });
  assert.equal(unchanged.postedAt, null);
  assert.equal(unchanged.movement, null);
  assert.deepEqual(unchanged.events.map((event) => event.action), ["issue.created"]);
  const posted = await attempt(ctx.userId);
  assert.equal(posted.movement?.quantity, -3);
  assert.deepEqual(posted.events.map((event) => event.action), ["issue.created", "issue.posted"]);
});

const historicalDate = new Date("2020-01-01");

async function issueWorkspace() {
  const userId = randomUUID();
  const org = await db.organization.create({
    data: {
      name: "Issue verification",
      currency: "INR",
      timezone: "Asia/Kolkata",
      members: { create: { role: "Owner", user: { create: { id: userId, email: userId + "@example.test", name: "Verifier" } } } },
      warehouses: { create: { name: "Main" } },
    },
    include: { warehouses: true },
  });
  const product = await db.product.create({ data: { orgId: org.id, name: "Mug" } });
  const sku = await db.sku.create({ data: { orgId: org.id, productId: product.id, code: "MUG" } });
  return {
    ctx: { orgId: org.id, userId, role: "Owner" as const },
    fields: { warehouseId: org.warehouses[0].id, skuId: sku.id },
  };
}

for (const receiptFirst of [true, false]) {
  test(`receipt and issue serialize when ${receiptFirst ? "receipt" : "issue"} holds the stock lock first`, async () => {
    const { lockStock, stock } = await import("../apps/api/src/modules/inventory/models/stock");
    const { save: saveIssue, post: postIssue } = await import("../apps/api/src/modules/inventory/models/issues");
    const { ctx, fields } = await issueWorkspace();
    const [receipt, issue] = await db.$transaction(async (tx) => [
      await save({ ...ctx, tx }, { ...fields, quantity: 10, received: historicalDate, cost: "100", reference: "" }),
      await saveIssue({ ...ctx, tx }, { ...fields, quantity: 3, issued: historicalDate, reason: "INTERNAL_USE", note: "" }),
    ]);
    const receiptPost = (tx: Context["tx"]) => post({ ...ctx, tx }, receipt.id, receipt.revision);
    const issuePost = (tx: Context["tx"]) => postIssue({ ...ctx, tx }, issue.id, issue.revision);
    const first = receiptFirst ? receiptPost : issuePost;
    const second = receiptFirst ? issuePost : receiptPost;
    let competing: Promise<unknown> | undefined;
    const primary = db.$transaction(async (tx) => {
      await lockStock({ ...ctx, tx }, fields.warehouseId, fields.skuId);
      competing = db.$transaction(second);
      // Prevent an unhandled rejection while awaiting the first transaction.
      void competing.catch(() => {});
      return first(tx);
    });
    if (receiptFirst) {
      await primary;
      await competing;
    } else {
      await assert.rejects(primary, { status: 409 });
      await competing;
      assert.equal((await db.issue.findUniqueOrThrow({ where: { id: issue.id } })).postedAt, null);
      await db.$transaction(issuePost);
    }
    const closing = await db.$transaction((tx) => stock({ ...ctx, tx }, fields));
    assert.equal(closing.onHand, 7);
    assert.equal(closing.movements.length, 2);
    assert.equal(await db.audit.count({ where: { issueId: issue.id, action: "issue.posted" } }), 1);
  });
}

test("an append-only application role cannot rewrite or clear audit events", async () => {
  const { ctx } = await issueWorkspace();
  const role = "pqerp_audit_test_" + randomUUID().replaceAll("-", "");
  const rollback = new Error("Rollback the test role and records");
  await assert.rejects(db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`CREATE ROLE "${role}" NOLOGIN`);
    await tx.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO "${role}"`);
    await tx.$executeRawUnsafe(`GRANT SELECT, INSERT ON "Audit" TO "${role}"`);
    await tx.$executeRawUnsafe(`SET LOCAL ROLE "${role}"`);
    const event = await tx.audit.create({
      data: { orgId: ctx.orgId, actorId: ctx.userId, action: "test.audit", target: "test" },
    });
    for (const sql of ['UPDATE "Audit" SET "action" = \'changed\'', 'DELETE FROM "Audit"', 'TRUNCATE "Audit"']) {
      await tx.$executeRawUnsafe("SAVEPOINT audit_permission");
      await assert.rejects(tx.$executeRawUnsafe(sql), { meta: { code: "42501", message: "ERROR: permission denied for table Audit" } });
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT audit_permission");
      await tx.$executeRawUnsafe("RELEASE SAVEPOINT audit_permission");
    }
    assert.deepEqual(await tx.audit.findUniqueOrThrow({ where: { id: event.id } }), event);
    throw rollback;
  }), (error) => error === rollback);
});

test("transfer posting rolls back both legs, replays once and serializes competing stock writes", async () => {
  const transfers = await import("../apps/api/src/modules/inventory/models/transfers");
  const issues = await import("../apps/api/src/modules/inventory/models/issues");
  const { stock } = await import("../apps/api/src/modules/inventory/models/stock");
  const { ctx, fields } = await issueWorkspace();
  const run = <T>(work: (context: Context) => Promise<T>) =>
    db.$transaction((tx) => work({ ...ctx, tx }));
  const main = fields.warehouseId;
  const showroom = await db.warehouse.create({ data: { orgId: ctx.orgId, name: "Showroom" } });
  const draft = (sourceId: string, destinationId: string, quantity: number) =>
    run((context) => transfers.save(context, { skuId: fields.skuId, sourceId, destinationId, quantity, transferred: historicalDate }));
  const commit = (id: string) => run((context) => transfers.post(context, id, 1));
  const balance = (warehouseId: string) => run((context) => stock(context, { ...fields, warehouseId })).then((s) => s.onHand);

  await run(async (context) => {
    const receipt = await save(context, { ...fields, quantity: 7, received: historicalDate, cost: "100", reference: "" });
    await post(context, receipt.id, 1);
  });
  const first = await draft(main, showroom.id, 3);
  await assert.rejects(run((context) => transfers.post({ ...context, userId: randomUUID() }, first.id, 1)), { code: "P2003" });
  assert.deepEqual(await run((context) => transfers.one(context, first.id)), first);
  assert.deepEqual(await Promise.all([balance(main), balance(showroom.id)]), [7, 0]);
  const [posted, replay] = await Promise.all([commit(first.id), commit(first.id)]);
  assert.deepEqual(posted, replay);
  assert.deepEqual(posted.movements.map((m) => m.quantity).sort((a, b) => a - b), [-3, 3]);
  assert.equal(posted.events.filter((e) => e.action === "transfer.posted").length, 1);
  assert.deepEqual(await Promise.all([balance(main), balance(showroom.id)]), [4, 3]);

  const out = await draft(main, showroom.id, 1);
  const back = await draft(showroom.id, main, 1);
  await Promise.all([commit(out.id), commit(back.id)]);
  assert.deepEqual(await Promise.all([balance(main), balance(showroom.id)]), [4, 3]);

  const spend = await draft(main, showroom.id, 4);
  const issue = await run((context) => issues.save(context, { ...fields, quantity: 4, issued: historicalDate, reason: "INTERNAL_USE", note: "" }));
  const results = await Promise.allSettled([commit(spend.id), run((context) => issues.post(context, issue.id, 1))]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const failure = results.find((r) => r.status === "rejected");
  assert.equal(failure?.reason.status, 409);
  assert.deepEqual(await Promise.all([balance(main), balance(showroom.id)]), [0, results[0].status === "fulfilled" ? 7 : 3]);
});

test("purchasing under a restricted role rolls back a delivery when the order audit fails", async () => {
  const po = await import("../apps/api/src/modules/purchasing/models/orders");
  const { ctx, fields } = await issueWorkspace();
  const suffix = randomUUID().replaceAll("-", "");
  const role = "purchase_test_" + suffix;
  const rollback = new Error("Roll back temporary test grants and fixtures");
  await assert.rejects(db.$transaction(async tx => {
    const context = { ...ctx, tx };
    await tx.$executeRawUnsafe(`CREATE ROLE "${role}" NOLOGIN`);
    await tx.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO "${role}"`);
    await tx.$executeRawUnsafe(`GRANT SELECT ON ALL TABLES IN SCHEMA public TO "${role}"`);
    await tx.$executeRawUnsafe(`GRANT INSERT ON "Audit","Supplier","PurchaseReceipt","Delivery","Movement" TO "${role}"`);
    await tx.$executeRawUnsafe(`GRANT INSERT,UPDATE ON "PurchaseOrder","PurchaseLine","Receipt","Warehouse" TO "${role}"`);
    await tx.$executeRawUnsafe(`SET LOCAL ROLE "${role}"`);
    const supplier = await po.createSupplier(context, "Paper supplier");
    const line = { skuId:fields.skuId, ordered:5, price:"45" };
    const order = await po.create(context, {supplierId:supplier.id, reference:"PO-001", warehouseId:fields.warehouseId, lines:[line,line]});
    await po.confirm(context,order.id);
    const input = {requestId:randomUUID(), received:historicalDate, reference:"Slip 1",
      lines:order.lines.map(l=>({lineId:l.id,quantity:2,cost:"44.50"}))};
    await tx.$executeRawUnsafe("RESET ROLE");
    // Only this transaction can see the temporary check. The final order event follows both receipt postings.
    await tx.$executeRawUnsafe(`ALTER TABLE "Audit" ADD CONSTRAINT "test_${suffix}" CHECK (action <> 'purchase.received') NOT VALID`);
    await tx.$executeRawUnsafe(`SET LOCAL ROLE "${role}"`);
    await tx.$executeRawUnsafe("SAVEPOINT delivery");
    await assert.rejects(po.receive(context,order.id,input), /23514|check constraint/i);
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT delivery");
    assert.equal(await tx.receipt.count({where:{orgId:ctx.orgId}}),0);
    assert.equal(await tx.delivery.count({where:{orgId:ctx.orgId}}),0);
    const after = await po.one(context,order.id);
    assert.deepEqual(after.lines.map(l=>l.received),[0,0]);
    assert.deepEqual(after.events.map(e=>e.action),["purchase.created","purchase.confirmed"]);
    await tx.$executeRawUnsafe("RESET ROLE");
    await tx.$executeRawUnsafe(`ALTER TABLE "Audit" DROP CONSTRAINT "test_${suffix}"`);
    await tx.$executeRawUnsafe(`SET LOCAL ROLE "${role}"`);
    const result = await po.receive(context,order.id,input);
    assert.equal(result.receipts.length,2);
    assert.deepEqual((await po.one(context,order.id)).lines.map(l=>l.outstanding),[3,3]);
    throw rollback;
  }), error=>error===rollback);
});
