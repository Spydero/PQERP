import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createOperator } from "./staff";

test("Finance previews and signs provisional stock, follows a late bill and opens its receipt", async ({
  page,
  browser,
}) => {
  const api = page.request;
  const login = await api.post("/api/auth/sign-up/email", {
    data: {
      name: "Valuation reviewer",
      email: randomUUID() + "@example.test",
      password: randomUUID(),
    },
  });
  expect(login.ok()).toBeTruthy();
  const org = await (
    await api.post("/api/organizations", {
      data: {
        name: "M5 browser",
        currency: "INR",
        timezone: "Asia/Kolkata",
        warehouse: "Main",
      },
    })
  ).json();
  const headers = { "X-Organization": org.id };
  async function post(path: string, data: unknown) {
    const res = await api.post("/api/" + path, { headers, data });
    expect(res.ok(), await res.text()).toBeTruthy();
    return res.json();
  }
  const member = await (await api.get("/api/organizations")).json();
  const warehouseId = member[0].organization.warehouses[0].id;
  const sku = await post("catalog/skus", { name: "Mug", code: "M5-MUG" });
  const supplier = await post("purchasing/suppliers", { name: "M5 supplier" });
  const order = await post("purchasing/orders", {
    reference: "PO-M5",
    supplierId: supplier.id,
    warehouseId,
    lines: [{ skuId: sku.id, ordered: 10, price: "100" }],
  });
  const path = "purchasing/orders/" + order.id;
  await post(path + "/confirm", {});
  const delivery = await post(path + "/deliveries", {
    reference: "DEL-M5",
    received: "2020-11-01",
    requestId: randomUUID(),
    lines: [{ lineId: order.lines[0].id, quantity: 10, cost: "100" }],
  });
  const receiptId = delivery.receipts[0].receiptId;
  const settings = await api.put("/api/finance/setup", {
    headers,
    data: {
      registrations: [{ registration: "KA-TEST", state: "29" }],
      irp: "Not applicable",
      mode: "Verification tax disabled",
      supplyTypes: ["Domestic goods"],
      series: "MUG",
      cutover: "2020-01-01",
      basis: "Exclusive",
      rounding: "Paise",
    },
  });
  expect(settings.ok()).toBeTruthy();
  const customer = await post("sales/customers", { name: "Customer" });
  const so = await post("sales/orders", {
    customerId: customer.id,
    warehouseId,
    reference: "SO-M5",
    priceBasis: "Exclusive",
    lines: [{ skuId: sku.id, ordered: 4, price: "175" }],
  });
  await post("sales/orders/" + so.id + "/confirm", { revision: 1 });
  const invoice = await post("finance/documents", {
    kind: "Invoice",
    orderId: so.id,
    requestId: randomUUID(),
    effective: "2020-11-02",
    reference: "INV-M5",
    lines: [{ lineId: so.lines[0].id, quantity: 4 }],
  });
  await post("finance/documents/" + invoice.id + "/post", {
    fingerprint: invoice.fingerprint,
  });
  await post("finance/documents/" + invoice.id + "/dispatch", {});
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Valuation & margin").click();
  await page.getByLabel("Report through", { exact: true }).fill("2020-11-30");
  await expect(
    page.getByText(/10 each at documented provisional cost/),
  ).toBeVisible();
  await expect(
    page.getByRole("row", { name: "Inventory at cost 600.00 600.00" }),
  ).toBeVisible();
  const desktop = page.viewportSize()!;
  const reportPanel = page.locator("section").filter({has:page.getByRole("heading",{name:"Inventory at cost",exact:true})}).first();
  await reportPanel.screenshot({path:test.info().outputPath("valuation-desktop.png")});
  await page.setViewportSize({width:390,height:844});
  const skuSummary = page.getByText("Valuation by SKU",{exact:true});
  await skuSummary.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("columnheader",{name:"SKU",exact:true})).toBeVisible();
  expect(await reportPanel.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await skuSummary.click();
  await reportPanel.screenshot({path:test.info().outputPath("valuation-mobile.png")});
  await page.setViewportSize(desktop);
  await button("Close valuation through 2020-11-30").click();
  await expect(page.getByText(/Signed through 2020-11-30/)).toBeVisible();
  const bill = await post("finance/documents", {
    kind: "Bill",
    supplierId: supplier.id,
    supplierTotal: "1040",
    effective: "2020-12-01",
    reference: "BILL-M5",
    requestId: randomUUID(),
    lines: [{ receiptId, quantity: 10, unitPrice: "104" }],
  });
  await post("finance/documents/" + bill.id + "/post", {
    fingerprint: bill.fingerprint,
  });
  await button("Refresh preview").click();
  await expect(
    page.getByRole("row", { name: "Inventory at cost 600.00 600.00" }),
  ).toBeVisible();
  await page.getByLabel("Report through", { exact: true }).fill("2020-12-31");
  await expect(
    page.getByRole("row", { name: "Inventory at cost FIFO 24.00 24.00" }),
  ).toBeVisible();
  await expect(
    page.getByRole("row", { name: "COGS Moving average 16.00 16.00" }),
  ).toBeVisible();
  await button("Trace 40").click();
  await expect(
    page.getByText("Inventory 24.00 · COGS 16.00 · Loss 0.00").first(),
  ).toBeVisible();
  const download = page.waitForEvent("download");
  await button("Export report").click();
  expect((await download).suggestedFilename()).toBe(
    "valuation-2020-12-31.json",
  );
  await page.screenshot({
    path: test.info().outputPath("december-valuation.png"),
  });
  await button(receiptId).click();
  await expect(
    page.getByText("DEL-M5", { exact: false }).first(),
  ).toBeVisible();
  await button("Valuation & margin").click();
  await button("BILL-M5").click();
  await expect(
    page.getByText("BILL-M5", { exact: false }).first(),
  ).toBeVisible();
  await post("inventory/entries", {
    kind: "ADJUSTMENT",
    requestId: randomUUID(),
    warehouseId,
    skuId: sku.id,
    quantity: 1,
    effective: "2021-01-01",
    reason: "Unpriced stock",
  });
  await button("Valuation & margin").click();
  await expect(page.getByText(/Supply documented cost/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^Close valuation through/ }),
  ).toBeDisabled();

  await button("Reports").click();
  await button("Finance").click();
  await page.getByRole("combobox",{name:"Report",exact:true}).selectOption("margin");
  await page.getByLabel("Through date").fill("2020-11-30");
  await expect(page.getByRole("row").filter({hasText:"FIFO"})).toContainText("600.00");
  await page.getByLabel("Through date").fill("2020-12-31");
  await page.getByLabel("Period start").fill("2020-12-01");
  for(const method of ["FIFO","Moving average"]){
    const row=page.getByRole("row").filter({hasText:method});
    await expect(row.locator("td").nth(4)).toHaveText("624.00");
    await expect(row.locator("td").nth(8)).toHaveText("24.00");
    await expect(row.locator("td").nth(9)).toHaveText("16.00");
  }
  const worker = await browser.newContext({
    baseURL: process.env.PQERP_TEST_URL,
  });
  try {
    await createOperator(api, worker.request, headers);
    const denied = await worker.newPage();
    await denied.goto("/");
    await expect(denied.getByRole("navigation")).toBeVisible();
    await expect(
      denied.getByRole("button", { name: "Valuation & margin" }),
    ).toHaveCount(0);
    expect(
      (
        await worker.request.get(
          "/api/finance/valuation/export?through=2020-12-31",
          { headers },
        )
      ).status(),
    ).toBe(403);
  } finally {
    await worker.close();
  }
});
