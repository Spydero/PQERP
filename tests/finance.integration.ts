import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { db, type Context, AfterCommit } from "../apps/api/src/domain";
import {
  prepare,
  post,
  dispatch,
} from "../apps/api/src/modules/finance/models/posting";
import { document, profile } from "../apps/api/src/modules/finance/models/input";
import { register } from "../apps/api/src/modules/finance/models/registration";
import { json } from "../apps/api/src/modules/finance/models/ledger";

after(() => db.$disconnect());

test("legacy price confirmation, audit rollback and lost IRP reply retain one invoice and number", async () => {
  const userId = randomUUID(),
    gstin = "29AAFCD5862R000",
    effective = "2020-04-10";
  const org = await db.organization.create({
    data: {
      name: "Registration verifier",
      currency: "INR",
      timezone: "Asia/Kolkata",
      members: {
        create: {
          role: "Owner",
          user: {
            create: {
              id: userId,
              email: userId + "@example.test",
              name: "Finance verifier",
            },
          },
        },
      },
      warehouses: { create: { name: "Main" } },
    },
    include: { warehouses: true },
  });
  const orgId = org.id;
  const run = <T>(op: (ctx: Context) => Promise<T>, actor = userId) =>
    db.$transaction((tx) => op({ tx, orgId, userId: actor, role: "Owner" }));
  const addr = {
    legalName: "Test seller",
    address: "10 Station Road",
    city: "Bengaluru",
    pin: "560001",
  };
  const settings = profile.parse({
    registrations: [{ registration: gstin, state: "29", address: addr }],
    supplyTypes: ["Domestic goods"],
    mode: "Verification GST",
    series: "MUG",
    basis: "Exclusive",
    irp: "Required",
    cutover: "2020-01-01",
    rounding: "Paise",
  });
  await db.financeProfile.create({
    data: {
      orgId,
      registration: gstin,
      state: "29",
      mode: settings.mode,
      series: settings.series,
      basis: settings.basis,
      rounding: settings.rounding,
      cutover: new Date(settings.cutover),
      jurisdiction: json(settings),
    },
  });
  await db.taxCode.create({
    data: {
      orgId,
      registration: gstin,
      classification: "6912",
      code: "MUG",
      effective: new Date(effective),
      treatment: "Taxable",
      rate: 18,
      cess: 0,
    },
  });
  const product = await db.product.create({
    data: { orgId, name: "Blue mug" },
  });
  const sku = await db.sku.create({
    data: { orgId, productId: product.id, code: "MUG", classification: "6912" },
  });
  const customer = await db.customer.create({
    data: { orgId, name: "Test buyer" },
  });
  const order = await db.salesOrder.create({
    data: {
      orgId,
      reference: "SO-OLD",
      warehouseId: org.warehouses[0].id,
      customerId: customer.id,
      currency: "INR",
      confirmedAt: new Date(),
    },
  });
  const line = await db.salesLine.create({
    data: {
      orgId,
      orderId: order.id,
      skuId: sku.id,
      ordered: 1,
      reserved: 1,
      unit: "each",
      price: "118",
      position: 1,
    },
  });
  const data = {
    requestId: randomUUID(),
    kind: "Invoice",
    reference: "DISP-OLD",
    effective,
    orderId: order.id,
    place: "29",
    customerTreatment: "Domestic",
    buyer: {
      ...addr,
      gstin: "29AWGPV7107B1Z1",
      state: "29",
      legalName: customer.name,
    },
    lines: [{ lineId: line.id, quantity: 1 }],
  };
  const draft = await run((c) => prepare(c, document.parse(data)));
  await assert.rejects(
    run((c) => post(c, draft.id, draft.fingerprint)),
    /legacy order price basis/,
  );
  const review = await run((c) =>
    prepare(c, document.parse({ ...data, basis: "Inclusive" }), draft.id),
  );
  await assert.rejects(
    run((c) => post(c, review.id, review.fingerprint), randomUUID()),
    { code: "P2003" },
  );
  assert.equal(
    (await db.financeProfile.findUniqueOrThrow({ where: { orgId } }))
      .nextNumber,
    1,
  );
  assert.equal(await db.financePortion.count({ where: { orgId } }), 0);
  const issued = await run((c) => post(c, review.id, review.fingerprint));
  const payload = issued.registrationPayload as {
    ValDtls: { TotInvVal: number; CgstVal: number; SgstVal: number };
    DocDtls: { No: string; Dt: string };
  };
  assert.deepEqual(
    [
      payload.ValDtls.TotInvVal,
      payload.ValDtls.CgstVal,
      payload.ValDtls.SgstVal,
    ],
    [118, 9, 9],
  );
  assert.equal(
    (await db.salesOrder.findUniqueOrThrow({ where: { id: order.id } }))
      .priceBasis,
    "Inclusive",
  );
  await assert.rejects(
    run((c) => dispatch(c, issued.id)),
    /IRP registration/,
  );
  const vars = [
    "PQERP_IRP_SANDBOX_TOKEN",
    "PQERP_IRP_SANDBOX_ORG",
    "PQERP_IRP_SANDBOX_GSTIN",
  ];
  const saved = vars.map((k) => process.env[k]);
  const originalFetch = globalThis.fetch;
  try {
    Object.assign(process.env, {
      PQERP_IRP_SANDBOX_TOKEN: "fixture",
      PQERP_IRP_SANDBOX_ORG: orgId,
      PQERP_IRP_SANDBOX_GSTIN: gstin,
    });
    const command = await run((c) => register(c, issued.id));
    assert.ok(command instanceof AfterCommit);
    let submissions = 0;
    globalThis.fetch = async () => {
      submissions++;
      throw Error("Simulated lost response");
    };
    await assert.rejects(command.run(), /uncertain/);
    await assert.rejects(
      run((c) => register(c, issued.id)),
      /Reconcile/,
    );
    assert.equal(submissions, 1);
    const irn = randomBytes(32).toString("hex");
    const qr = {
      data: JSON.stringify({
        SellerGstin: gstin,
        BuyerGstin: data.buyer.gstin,
        DocNo: issued.number,
        DocDt: payload.DocDtls.Dt,
        TotInvVal: 118,
        Irn: irn,
      }),
    };
    let providerStatus = "ACT";
    globalThis.fetch = async (_url, options) => {
      assert.equal(options?.method, "GET");
      return Response.json({
        Irn: irn,
        Status: providerStatus,
        AckNo: 123,
        AckDt: effective,
        SignedInvoice: "fixture",
        SignedQRCode:
          "mock." +
          Buffer.from(JSON.stringify(qr)).toString("base64url") +
          ".fixture",
      });
    };
    const recover = await run((c) => register(c, issued.id, irn));
    assert.ok(recover instanceof AfterCommit);
    const registered = await recover.run();
    assert.equal(registered.number, issued.number);
    assert.equal(registered.registrationState, "Sandbox registered");
    assert.match(
      (registered.registrationResponse as { qrImage: string }).qrImage,
      /^data:image\/png;base64,/,
    );
    providerStatus = "CNL";
    const verifyCancellation = await run((c) => register(c, issued.id, irn));
    assert.ok(verifyCancellation instanceof AfterCommit);
    await verifyCancellation.run();
    await assert.rejects(
      run((c) => dispatch(c, issued.id)),
      /provider cancelled/,
    );
    assert.equal(
      await db.audit.count({
        where: { orgId, target: issued.id, action: "finance.posted" },
      }),
      1,
    );
  } finally {
    globalThis.fetch = originalFetch;
    vars.forEach((k, i) => {
      if (saved[i] === undefined) delete process.env[k];
      else process.env[k] = saved[i];
    });
  }
});
