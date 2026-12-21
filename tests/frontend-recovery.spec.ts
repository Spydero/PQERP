import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

async function prepare(page: Page) {
  const api = page.request;
  const signup = await api.post("/api/auth/sign-up/email", {
    data: { name: "Owner", email: randomUUID() + "@example.test", password: randomUUID() },
  });
  expect(signup.ok()).toBeTruthy();
  const org = await api.post("/api/organizations", {
    data: { name: "Recovery", warehouse: "Main", currency: "INR", timezone: "Asia/Kolkata" },
  });
  expect(org.ok()).toBeTruthy();
  const headers = { "X-Organization": (await org.json()).id };
  const warehouseId = (await (await api.get("/api/organizations")).json())[0]
    .organization.warehouses[0].id;
  const sku = await api.post("/api/catalog/skus", { headers, data: { code: "CUP", name: "Cup" } });
  expect(sku.ok()).toBeTruthy();
  const opening = await api.post("/api/inventory/entries", {
    headers,
    data: {
      warehouseId, skuId: (await sku.json()).id, kind: "OPENING", quantity: 2,
      effective: "2020-01-01", unitCost: "5", reason: "Opening", requestId: randomUUID(),
    },
  });
  expect(opening.ok()).toBeTruthy();
  return { headers, warehouseId };
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("a pre-save stock read cannot hide a newly saved shortage", async ({ page }) => {
  const { warehouseId } = await prepare(page);
  await page.goto("/");
  await button(page, "Reports").click();
  await button(page, "Edit minimum").click();
  await page.getByLabel("Minimum for CUP at Main").fill("3");

  // Hold the write until the filtered read has captured the old stock minimum.
  const write = Promise.withResolvers<void>();
  const stale = Promise.withResolvers<void>();
  await page.route("**/api/inventory/reports/minimum", async route => {
    await write.promise;
    await route.continue();
  });
  await page.route(url => url.pathname.endsWith("/reports/below-minimum")
    && url.searchParams.get("search") === "CUP", async route => {
    const response = await route.fetch();
    expect((await response.json()).rows).toEqual([]);
    write.resolve();
    await stale.promise;
    await route.fulfill({ response });
  }, { times: 1 });
  try {
    await button(page, "Save minimum").click();
    await page.getByRole("combobox", { name: "Report", exact: true }).selectOption("below-minimum");
    await page.getByRole("combobox", { name: "Warehouse", exact: true }).selectOption(warehouseId);
    await page.getByLabel("Search", { exact: true }).fill("CUP");
    await expect(page.getByRole("button", { name: /Below minimum 1 SKU/ })).toBeVisible();
  } finally {
    write.resolve();
    stale.resolve();
  }
  await page.unrouteAll({ behavior: "wait" });
  const row = page.getByRole("row").filter({ hasText: "CUP" });
  await expect(row).toHaveCount(1);
  await expect(row.locator("td").nth(8)).toHaveText("1");
  const download = page.waitForEvent("download");
  await button(page, "Export selected report").click();
  const report = JSON.parse(await readFile((await (await download).path())!, "utf8"));
  expect(report.rows).toHaveLength(1);
  expect(report.rows[0].cells).toMatchObject({ sku: "CUP", shortfall: 1 });
});

for (const [tab, endpoint, retry, success] of [
  ["Inventory", "inventory/stock", "Retry inventory", "2 each"],
  ["Reports", "inventory/reports/position", "Retry report", "Source rows 1"],
  ["Billing", "finance/documents", "Retry", "No outstanding balances."],
  ["Cash & Bank", "finance/documents", "Retry", "Awaiting reconciliation (0)"],
  ["Sales", "sales/orders", "Retry sales orders", "No sales orders yet."],
  ["Purchasing", "purchasing/orders", "Retry purchase orders", "No purchase orders yet."],
]) {

  test(tab + " hides empty states when a refresh fails", async ({ page }) => {
    await prepare(page);
    await page.goto("/");
    if (tab !== "Inventory") await button(page, tab).click();
    const main = page.locator("main");
    await expect(main).toContainText(success);
    await button(page, "Catalog").click();
    await page.route(url => url.pathname === "/api/" + endpoint, route =>
      route.fulfill({ status: 503, json: { message: "Refresh unavailable" } }),
      { times: 1 });
    await button(page, tab).click();
    await expect(main).toContainText("Refresh unavailable");
    await expect(main).not.toContainText(success);
    await button(page, retry).click();
    await expect(main).toContainText(success);
    await expect(main).not.toContainText("Refresh unavailable");
    await expect(button(page, retry)).toHaveCount(0);
  });
  test(tab + " recovers from incomplete and unavailable responses", async ({ page }) => {
    const errors: Error[] = [];
    page.on("pageerror", error => errors.push(error));
    await prepare(page);
    let attempts = 0;
    await page.route(url => url.pathname === "/api/" + endpoint, route => {
      attempts++;
      if (attempts === 1) return route.fulfill({ json: {} });
      if (attempts === 2) {
        const partial = tab === "Inventory" ? { onHand: 0 }
          : tab === "Reports" ? { rows: [] }
          : endpoint === "finance/documents" ? [{ id: "partial", kind: "Bill", entries: [], outstanding: null }]
          : [{ id: "incomplete" }];
        return route.fulfill({ json: partial });
      }
      if (attempts === 3) return route.fulfill({ status: 503, json: { message: "Temporarily offline" } });
      return route.continue();
    });
    await page.goto("/");
    if (tab !== "Inventory") await button(page, tab).click();
    const main = page.locator("main");
    for (const message of ["incomplete", "incomplete", "Temporarily offline"]) {
      await expect(main.getByRole("alert").filter({ hasText: message })).toBeVisible();
      await expect(main).not.toContainText(success);
      await expect(page.getByRole("navigation", { name: "Workspace" })).toBeVisible();
      if (tab === "Inventory") await expect(main.locator(".balance strong")).toHaveCount(0);
      if (tab === "Reports") await expect(main).not.toContainText("No matching rows.");
      const retried = page.waitForResponse(r => new URL(r.url()).pathname === "/api/" + endpoint);
      await button(page, retry).click();
      await retried;
    }
    await expect(main).toContainText(success);
    await expect(button(page, retry)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("invoice series validation agrees with the API", async ({ page }) => {
  const { headers } = await prepare(page);
  const patternErrors: string[] = [];
  page.on("console", msg => {
    if (msg.text().includes("Pattern attribute")) patternErrors.push(msg.text());
  });
  let writes = 0;
  page.on("request", req => {
    if (req.method() === "PUT" && req.url().endsWith("/finance/setup")) writes++;
  });
  await page.goto("/");
  await button(page, "Billing").click();
  await button(page, "Invoicing setup").click();
  await page.getByLabel("Registration identifier").fill("KA-TEST");
  await page.getByLabel("Seller state code").fill("29");
  await page.getByLabel("Tax mode").selectOption("Verification tax disabled");
  await page.getByLabel("IRP applicability").selectOption("Not applicable");
  await page.getByLabel("Cutover date").fill("2020-01-01");
  const series = page.getByLabel("Invoice series");
  const save = button(page, "Save invoicing setup");
  for (const invalid of ["lower", "12!", "ABCDEFGHIJK"]) {
    await series.fill(invalid);
    await expect(series).toHaveJSProperty("willValidate", true);
    expect(await series.evaluate((el: HTMLInputElement) => el.validity.patternMismatch)).toBe(true);
    await save.click();
    const result = await page.request.put("/api/finance/setup", {
      headers,
      data: {
        registrations: [{ registration: "KA-TEST", state: "29" }], supplyTypes: ["Domestic goods"],
        series: invalid, mode: "Verification tax disabled", irp: "Not applicable",
        cutover: "2020-01-01", basis: "Exclusive", rounding: "Paise",
      },
    });
    expect(result.status()).toBe(422);
  }
  expect(writes).toBe(0);
  await series.fill("A-12");
  await save.click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  expect(writes).toBe(1);
  expect(patternErrors).toEqual([]);
});
