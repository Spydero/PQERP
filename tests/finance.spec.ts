import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";

test("dispatch invoice, collect next day and reconcile the printed amount", async ({
  page,
}, info) => {
  const api = page.request;
  const login = await api.post("/api/auth/sign-up/email", {
    data: {
      email: randomUUID() + "@example.test",
      password: randomUUID(),
      name: "Mira",
    },
  });
  expect(login.ok()).toBeTruthy();
  const organization = await api.post("/api/organizations", {
    data: {
      name: "Northstar Finance Verification",
      warehouse: "Main",
      timezone: "Asia/Kolkata",
      currency: "INR",
    },
  });
  const org = await organization.json();
  const headers = { "X-Organization": org.id };
  const create = async (path: string, data: unknown) => {
    const response = await api.post("/api/" + path, { data, headers });
    expect(response.ok(), await response.text()).toBeTruthy();
    return response.json();
  };
  const warehouseId = (
    await (await api.get("/api/organizations", { headers })).json()
  )[0].organization.warehouses[0].id;
  const sku = await create("catalog/skus", {
    name: "Blue mug",
    code: "MUG-BLUE",
  });
  await create("inventory/entries", {
    kind: "OPENING",
    requestId: randomUUID(),
    warehouseId,
    skuId: sku.id,
    effective: "2020-04-01",
    quantity: 7,
    unitCost: "100",
    reason: "Verified opening",
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const shot = async (file: string) =>
    page.screenshot({
      path:
        process.env.PQERP_FINANCE_WALKTHROUGH === "1"
          ? "screenshots/" + file
          : info.outputPath(file),
      fullPage: true,
    });
  await page.goto("/");
  await button("Billing").click();
  await button("Invoicing setup").click();
  await page.getByLabel("Registration identifier").fill("KA-TEST");
  await page.getByLabel("Seller state code").fill("29");
  await page.getByLabel("Tax mode").selectOption("Verification tax disabled");
  await page.getByLabel("IRP applicability").selectOption("Not applicable");
  await page.getByLabel("Invoice series").fill("MUG");
  await page.getByLabel("Cutover date").fill("2020-04-01");
  await button("Save invoicing setup").click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await shot("40-invoicing-setup.png");
  const customer = await create("sales/customers", { name: "Riverbend Books" });
  const order = await create("sales/orders", {
    customerId: customer.id,
    warehouseId,
    reference: "SO-1001",
    lines: [{ skuId: sku.id, ordered: 5, price: "175" }],
  });
  await create("sales/orders/" + order.id + "/confirm", { revision: 1 });
  await button("Sales").click();
  await button("SO-1001").click();
  await button("Ship items").click();
  await page.getByLabel("Dispatch date").fill("2020-04-10");
  await page.getByLabel("Shipment reference").fill("DISP-3");
  await page.getByRole("spinbutton").fill("3");
  await button("Prepare dispatch invoice").click();
  await button("Issue verification invoice").click();
  await expect(page.getByText("Invoice total INR 525.00")).toBeVisible();
  await button("Post billed dispatch").click();
  await expect(page.getByText("Dispatched · DISP-3", { exact: true })).toBeVisible();
  await expect(page.getByText("Invoice issued", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Invoice", exact: true })).toBeVisible();
  await expect(page.getByText("Test copy", { exact: true })).toBeVisible();
  await expect(page.getByText("Bill to", { exact: true })).toBeVisible();
  await shot("41-dispatch-invoice.png");
  await page.pdf({ path: info.outputPath("invoice.pdf"), format: "A4" });
  await button("Sales order SO-1001").click();
  await button("Cancel quantities").click();
  await page
    .getByLabel("Reason for cancellation")
    .fill("Customer cancelled the remainder");
  await page.getByRole("spinbutton").fill("2");
  await button("Confirm cancellation").click();
  await expect(page.getByText("Closed", { exact: true })).toBeVisible();
  await button("Cash & Bank").click();
  await button("Customer receipt").click();
  await page.getByLabel("Receipt reference").fill("RCPT-200");
  await page.getByLabel("Payment received on").fill("2020-04-11");
  await page.getByRole("spinbutton").fill("200");
  await expect(page.getByText("Remaining after posting · INR 325.00")).toBeVisible();
  await shot("50-receipt-preview.png");
  await button("Save draft").click();
  const loadInvoices = async () => (await (await api.get("/api/finance/documents",{headers})).json()) as {id:string;number:string;outstanding:string}[];
  const firstInvoice = (await loadInvoices()).find(d=>d.number==="TEST-MUG-000001")!;
  expect(firstInvoice.outstanding).toBe("525.00");
  await button("Post customer receipt").click();
  await expect(page.getByText("Cash · INR 200")).toBeVisible();
  await button("Billing").click();
  await expect(page.getByText("INR 325.00", { exact: true })).toBeVisible();
  await shot("42-billing-balances.png");
  await button("TEST-MUG-000001").click();
  await expect(page.getByText("Invoice total INR 525.00")).toBeVisible();
  await expect(page.getByText("Outstanding INR 325.00")).toBeVisible();
  await expect(button("Customer receipt · RCPT-200 · INR 200.00 applied")).toBeVisible();
  await shot("42a-invoice-after-payment.png");
  const download = page.waitForEvent("download");
  await page.getByRole("button", {name:"Download PDF"}).click();
  const invoiceFile = await download;
  expect(invoiceFile.suggestedFilename()).toMatch(/^TEST-.*\.pdf$/);
  await invoiceFile.saveAs(info.outputPath("paid-download.pdf"));
  await page.pdf({ path: info.outputPath("invoice-after-receipt.pdf"), format: "A4" });
  await button("Cash & Bank").click();
  await button("Transfer").click();
  await page.getByLabel("Document reference").fill("CASH-TO-BANK");
  await page.getByLabel("Effective date").fill("2020-04-12");
  await page.getByLabel("Amount (INR)").fill("200");
  await button("Save draft").click();
  await expect(page.getByRole("heading", { name: "INR 200 from Cash to Bank" })).toBeVisible();
  await expect(page.getByText("Effective date · 2020-04-12")).toBeVisible();
  await shot("43a-transfer-review.png");
  await button("Post transfer").click();
  await expect(page.getByText("Cash · INR -200")).toBeVisible();
  await expect(page.getByText("Bank · INR 200")).toBeVisible();
  await shot("43-cash-transfer.png");
  await button("Cash Flow").click();
  await expect(page.getByText("CASH-TO-BANK", { exact: true })).toHaveCount(2);
  await expect(page.getByText("INR 200.00", { exact: true })).toHaveCount(2);
  await shot("44-cash-flow.png");
  await button("Reports").click();
  await button("Finance").click();
  await page.getByRole("combobox",{name:"Report",exact:true}).selectOption("outstanding");
  await page.getByLabel("Through date").fill("2020-04-11");
  await expect(button("Receivables 325.00")).toBeVisible();
  await page.getByRole("combobox",{name:"Report",exact:true}).selectOption("cash");
  await page.getByLabel("Period start").fill("2020-04-11");
  await page.getByLabel("Through date").fill("2020-04-12");
  await expect(button("Inflow 200.00")).toBeVisible();
  await button("2020-04-12 0.00").click();
  await expect(page.getByRole("row").filter({hasText:"CASH-TO-BANK"})).toHaveCount(2);
  await expect(page.getByRole("row").filter({hasText:"RCPT-200"})).toHaveCount(0);
  await button("Cash Flow").click();
  await page.getByLabel("Through", { exact: true }).fill("2020-04-10");
  await page.getByLabel("From", { exact: true }).fill("2020-04-11");
  await expect(page.getByText("Start date follows end date.", { exact: true })).toBeVisible();
  await page.getByLabel("Through", { exact: true }).fill("2020-04-11");
  await expect(page.getByText("Start date follows end date.", { exact: true })).toHaveCount(0);
  await expect(button("CASH-TO-BANK")).toHaveCount(0);
  await button("RCPT-200").click();
  await expect(page.getByText("Cash · INR 200")).toBeVisible();
  await button("Cash & Bank").click();
  await button("Transfer").click();
  await page.getByLabel("Transfer from").selectOption("Bank");
  await expect(page.getByLabel("Transfer to")).toHaveValue("Cash");
  await page.getByLabel("Document reference").fill("BANK-TO-CASH");
  await page.getByLabel("Effective date").fill("2020-04-13");
  await page.getByLabel("Amount (INR)").fill("200");
  await button("Save draft").click();
  await expect(page.getByRole("heading", { name: "INR 200 from Bank to Cash" })).toBeVisible();
  await button("Post transfer").click();
  await expect(page.getByText("Bank · INR -200")).toBeVisible();
  await expect(page.getByText("Cash · INR 200")).toBeVisible();
  const secondOrder = await create("sales/orders", {
    customerId: customer.id, warehouseId, reference: "SO-SPLIT",
    lines: [{ skuId: sku.id, ordered: 1, price: "175" }],
  });
  await create("sales/orders/" + secondOrder.id + "/confirm", { revision: 1 });
  const draft = await create("finance/documents", {
    kind: "Invoice", reference: "DISP-SPLIT", orderId: secondOrder.id, requestId: randomUUID(),
    effective: "2020-04-14", lines: [{lineId:secondOrder.lines[0].id, quantity:1}],
  });
  const secondInvoice = await create("finance/documents/"+draft.id+"/post", {fingerprint:draft.fingerprint});
  const split = await create("finance/documents", {
    kind: "Customer receipt", reference: "RCPT-SPLIT", requestId: randomUUID(), account:"Cash",
    effective: "2020-04-14", allocations: [
      {sourceId:firstInvoice.id,amount:"80.05"},{sourceId:secondInvoice.id,amount:"19.95"},
    ],
  });
  await create("finance/documents/"+split.id+"/post", {fingerprint:split.fingerprint});
  await page.reload();
  for (const [number,applied,balance] of [[firstInvoice.number,"80.05","244.95"],[secondInvoice.number,"19.95","155.05"]]) {
    await button("Billing").click();
    await button(number).click();
    await expect(button("Customer receipt · RCPT-SPLIT · INR "+applied+" applied")).toBeVisible();
    await expect(page.getByText("Outstanding INR "+balance)).toBeVisible();
  }
  await button("Cash & Bank").click();
  await button("Customer receipt").click();
  await page.getByLabel("Receipt reference").fill("RCPT-PAISE");
  await page.getByLabel("Payment received on").fill("2020-04-15");
  const allocation = page.getByLabel(/TEST-MUG-000001.*outstanding/);
  await allocation.fill("1e2");
  expect(await allocation.evaluate(el => (el as HTMLInputElement).validity.customError)).toBe(true);
  await allocation.fill(".01");
  await expect(page.getByText("Remaining after posting · INR 244.94")).toBeVisible();
  await button("Save draft").click();
  await button("Post customer receipt").click();
  await expect(page.getByText("Cash · INR 0.01", {exact:true})).toBeVisible();
  const updated = (await loadInvoices()).find(d => d.id === firstInvoice.id);
  expect(updated?.outstanding).toBe("244.94");
  const documents = await (await api.get("/api/finance/documents", {headers})).json();
  const receipt = documents.find((d: {reference:string}) => d.reference === "RCPT-PAISE");
  const detail = await (await api.get("/api/finance/documents/" + receipt.id, {headers})).json();
  expect(detail.input.allocations).toEqual([{sourceId:firstInvoice.id,amount:"0.01"}]);
  expect(detail.events.map((event: {action:string}) => event.action)).toEqual(["finance.draft.created","finance.posted"]);
  const report = await (await api.get("/api/finance/flow?from=2020-04-15&to=2020-04-15", {headers})).json();
  expect(report.inflow).toBe("0.01");

});

test("supplier matching preserves receipt cost after a credit and payment", async ({
  page,
}, info) => {
  const api = page.request;
  const signup = await api.post("/api/auth/sign-up/email", {
    data: {
      email: randomUUID() + "@example.test",
      password: randomUUID(),
      name: "Mira",
    },
  });
  expect(signup.ok()).toBeTruthy();
  const org = await (
    await api.post("/api/organizations", {
      data: {
        name: "Northstar Purchase Verification",
        warehouse: "Main",
        currency: "INR",
        timezone: "Asia/Kolkata",
      },
    })
  ).json();
  const headers = { "X-Organization": org.id };
  const create = async (path: string, data: unknown) => {
    const r = await api.post("/api/" + path, { headers, data });
    expect(r.ok(), await r.text()).toBeTruthy();
    return r.json();
  };
  const warehouseId = (
    await (await api.get("/api/organizations", { headers })).json()
  )[0].organization.warehouses[0].id;
  const sku = await create("catalog/skus", {
    name: "Blue mug",
    code: "MUG-BLUE",
  });
  const supplier = await create("purchasing/suppliers", {
    name: "Riverbend Supply",
  });
  const po = await create("purchasing/orders", {
    reference: "PO-1042",
    warehouseId,
    supplierId: supplier.id,
    lines: [{ skuId: sku.id, ordered: 10, price: "100" }],
  });
  await create("purchasing/orders/" + po.id + "/confirm", {});
  await create("purchasing/orders/" + po.id + "/deliveries", {
    requestId: randomUUID(),
    received: "2020-04-05",
    reference: "RB-201",
    lines: [{ lineId: po.lines[0].id, quantity: 10, cost: "100" }],
  });
  const customer = await create("sales/customers", { name: "Riverbend Books" });
  const sale = await create("sales/orders", {
    reference: "SO-1002",
    warehouseId,
    customerId: customer.id,
    lines: [{ skuId: sku.id, ordered: 4, price: "175" }],
  });
  await create("sales/orders/" + sale.id + "/confirm", { revision: 1 });
  await create("sales/orders/" + sale.id + "/shipments", {
    requestId: randomUUID(),
    effective: "2020-04-06",
    reference: "DISP-4",
    lines: [{ lineId: sale.lines[0].id, quantity: 4 }],
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await button("Billing").click();
  for (const [ref, units, total] of [
    ["RB-BILL-6", "6", "630"],
    ["RB-BILL-4", "4", "420"],
  ]) {
    await button("Supplier bill").click();
    await page.getByLabel("Document reference").fill(ref);
    await page
      .getByRole("combobox", { name: "Supplier", exact: true })
      .selectOption(supplier.id);
    await page.getByLabel("Matched units").fill(units);
    await page.getByLabel("Supplier unit price").fill("105");
    await page.getByLabel("Supplier total").fill(total);
    await button("Save draft").click();
    await button("Post bill").click();
    await expect(page.getByText("Posted", { exact: true })).toBeVisible();
    await button("Back to Billing").click();
  }
  await button("Credit").click();
  await page.getByLabel("Document reference").fill("RB-CREDIT-10");
  await page
    .getByLabel("Source document")
    .selectOption({ label: "RB-BILL-6 · Riverbend Supply" });
  await page.getByLabel("Amount (INR)").fill("10");
  await page
    .getByLabel("Reason", { exact: true })
    .fill("Supplier price allowance");
  await button("Save draft").click();
  await button("Post credit").click();
  await expect(page.getByText("Posted", { exact: true })).toBeVisible();
  await button("Cash & Bank").click();
  await button("Supplier payment").click();
  await page.getByLabel("Document reference").fill("BANK-1040");
  await page
    .getByRole("combobox", { name: "Account", exact: true })
    .selectOption("Bank");
  await page.getByLabel(/RB-BILL-6 ·/).fill("620");
  await page.getByLabel(/RB-BILL-4 ·/).fill("420");
  await button("Save draft").click();
  await button("Post supplier payment").click();
  await expect(page.getByText("Bank · INR -1040")).toBeVisible();
  await button("Billing").click();
  const row = page.getByRole("row").filter({ has: button("RB-201") });
  await expect(row).toContainText("1040.00");
  await expect(row).toContainText("1000.00");
  await expect(row).toContainText("40.00");
  const stock = await api.get("/api/inventory/stock", {
    headers,
    params: { warehouseId, skuId: sku.id },
  });
  expect((await stock.json()).onHand).toBe(6);
  await page.screenshot({
    path:
      process.env.PQERP_FINANCE_WALKTHROUGH === "1"
        ? "screenshots/45-supplier-cost-evidence.png"
        : info.outputPath("supplier-cost.png"),
    fullPage: true,
  });
  await button("RB-201").click();
  await expect(
    page.getByRole("heading", { name: "Linked billing documents" }),
  ).toBeVisible();
});

test("mixed-rate printed invoice survives a failed dispatch and a later rate change", async ({
  page,
}, info) => {
  const request = page.request;
  await request.post("/api/auth/sign-up/email", {
    data: {
      name: "Mira",
      email: randomUUID() + "@example.test",
      password: randomUUID(),
    },
  });
  const org = await (
    await request.post("/api/organizations", {
      data: {
        name: "Northstar GST Verification",
        warehouse: "Main",
        currency: "INR",
        timezone: "Asia/Kolkata",
      },
    })
  ).json();
  const headers = { "X-Organization": org.id };
  const post = async (path: string, data: unknown, method = "POST") => {
    const r = await request.fetch("/api/" + path, { headers, data, method });
    expect(r.ok(), await r.text()).toBeTruthy();
    return r.json();
  };
  const get = async (path: string) =>
    (await request.get("/api/" + path, { headers })).json();
  const warehouseId = (await get("organizations"))[0].organization.warehouses[0]
    .id;
  await post(
    "finance/setup",
    {
      registrations: [{ registration: "KA-TEST", state: "29" }],
      supplyTypes: ["Domestic goods"],
      mode: "Verification GST",
      series: "GST",
      basis: "Exclusive",
      rounding: "Paise",
      irp: "Not applicable",
      cutover: "2020-04-01",
    },
    "PUT",
  );
  const customer = await post("sales/customers", { name: "Riverbend Books" });
  const lines = [];
  for (const [code, price, rate] of [
    ["MUG-BLUE", "118", "5"],
    ["SAMPLE", "0.0555", "18"],
  ]) {
    const sku = await post("catalog/skus", {
      name: code === "SAMPLE" ? "Sample label" : "Blue mug",
      code,
    });
    await post("finance/codes", {
      registration: "KA-TEST",
      classification: code,
      code: "GST-" + rate,
      effective: "2020-04-01",
      rate,
      treatment: "Taxable",
    });
    await post(
      "finance/classification/" + sku.id,
      { classification: code },
      "PUT",
    );
    await post("inventory/entries", {
      warehouseId,
      skuId: sku.id,
      kind: "OPENING",
      quantity: 2,
      unitCost: "1",
      requestId: randomUUID(),
      reason: "Opening",
      effective: "2020-04-01",
    });
    lines.push({ skuId: sku.id, ordered: 1, price });
  }
  const o = await post("sales/orders", {
    customerId: customer.id,
    warehouseId,
    reference: "SO-GST-2",
    lines,
  });
  await post("sales/orders/" + o.id + "/confirm", { revision: 1 });
  const draft = await post("finance/documents", {
    kind: "Invoice",
    reference: "GST-DISPATCH",
    orderId: o.id,
    requestId: randomUUID(),
    effective: "2020-04-10",
    place: "29",
    customerTreatment: "Domestic",
    lines: o.lines.map((l: { id: string }) => ({ lineId: l.id, quantity: 1 })),
  });
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await b("Billing").click();
  await b("GST-DISPATCH").click();
  await b("Issue verification invoice").click();
  await expect(page.getByText("Invoice total INR 123.98")).toBeVisible();
  await expect(b("Post billed dispatch")).toBeVisible();
  const issued = await get("finance/documents/" + draft.id);
  expect(issued.registrationPayload.ValDtls).toMatchObject({
    TotInvVal: 123.98,
    CgstVal: 2.96,
    SgstVal: 2.96,
  });
  const params = new URLSearchParams({
    warehouseId,
    skuId: lines[0].skuId,
    effective: "2020-04-10",
  });
  const preview = await get("inventory/entries/preview?" + params);
  await post("inventory/entries", {
    ...Object.fromEntries(params),
    kind: "COUNT",
    quantity: 2,
    version: preview.version,
    requestId: randomUUID(),
    reason: "Same-day count",
  });
  await b("Post billed dispatch").click();
  await expect(
    page.getByRole("alert").filter({ hasText: /count/i }),
  ).toBeVisible();
  const failed = await get("finance/documents/" + draft.id);
  expect(
    failed.events.some(
      (e: { action: string }) => e.action === "finance.dispatch.failed",
    ),
  ).toBeTruthy();
  expect(failed.shipmentId).toBeNull();
  expect(failed.number).toBe(issued.number);
  expect(
    failed.events.filter(
      (e: { action: string }) => e.action === "finance.posted",
    ),
  ).toHaveLength(1);
  const sale = await get("sales/orders/" + o.id);
  expect(sale.shipments).toHaveLength(0);
  await page.getByLabel("Actual dispatch date").fill("2020-04-11");
  await b("Post billed dispatch").click();
  await expect(page.getByText(/^Dispatched ·/)).toBeVisible();
  await post("finance/codes", {
    registration: "KA-TEST",
    classification: "MUG-BLUE",
    code: "GST-5",
    effective: "2020-04-11",
    rate: "12",
    treatment: "Taxable",
  });
  await b("Sales").click();
  await b("Billing").click();
  await b(issued.number).click();
  await expect(page.getByText("Invoice total INR 123.98")).toBeVisible();
  await page.pdf({ format: "A4", path: info.outputPath("mixed-rate.pdf") });
  const download = page.waitForEvent("download");
  await page.getByRole("button", {name:"Download PDF"}).click();
  const invoiceFile = await download;
  expect(invoiceFile.suggestedFilename()).toMatch(/^TEST-.*\.pdf$/);
  await invoiceFile.saveAs(info.outputPath("mixed-download.pdf"));
  await page.screenshot({
    path:
      process.env.PQERP_FINANCE_WALKTHROUGH === "1"
        ? "screenshots/46-issued-gst-invoice.png"
        : info.outputPath("issued-gst.png"),
    fullPage: true,
  });
});
