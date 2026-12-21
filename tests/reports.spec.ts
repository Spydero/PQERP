import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("Reports preserves the low-stock selection across sources, charts, keyboard drill and export", async ({
  page,
}) => {
  const api = page.request;
  await api.post("/api/auth/sign-up/email", {
    data: {
      name: "Report reviewer",
      email: randomUUID() + "@example.test",
      password: randomUUID(),
    },
  });
  const org = await (
    await api.post("/api/organizations", {
      data: {
        name: "Report verification",
        warehouse: "Main",
        currency: "INR",
        timezone: "Asia/Kolkata",
      },
    })
  ).json();
  const headers = { "X-Organization": org.id };
  const post = async (path: string, data: unknown) => {
    const res = await api.post("/api/" + path, { headers, data });
    expect(res.ok(), await res.text()).toBeTruthy();
    return res.json();
  };
  const warehouseId = (await (await api.get("/api/organizations")).json())[0]
    .organization.warehouses[0].id;
  const { id: skuId } = await post("catalog/skus", {
    name: "Cup",
    code: "CUP",
  });
  const customer = await post("sales/customers", { name: "Retail" });
  await post("inventory/entries", {
    kind: "OPENING",
    skuId,
    warehouseId,
    quantity: 12,
    unitCost: "100",
    effective: "2020-04-01",
    reason: "Opening",
    requestId: randomUUID(),
  });
  async function order(reference: string, quantities: number[]) {
    const draft = await post("sales/orders", {
      warehouseId,
      customerId: customer.id,
      reference,
      lines: quantities.map((ordered) => ({ skuId, ordered, price: "175" })),
    });
    return post("sales/orders/" + draft.id + "/confirm", { revision: 1 });
  }
  const first = await order("Complete", [1, 1]);
  const shipped = await post("sales/orders/" + first.id + "/shipments", {
    requestId: randomUUID(),
    effective: "2020-04-02",
    lines: first.lines.map((l: { id: string }) => ({
      lineId: l.id,
      quantity: 1,
    })),
  });
  const stock = await (
    await api.get("/api/inventory/issues/" + shipped.items[0].issueId, {
      headers,
    })
  ).json();
  const auth = await post("returns/sources/" + stock.movement.id, {
    reason: "Customer return",
    quantity: 1,
    requestId: randomUUID(),
  });
  await post("returns/" + auth.id + "/post", {
    action: "HOLD",
    quantity: 1,
    effective: "2020-04-03",
    reason: "Inspect",
    requestId: randomUUID(),
  });
  const issue2 = await (
    await api.get("/api/inventory/issues/" + shipped.items[1].issueId, {
      headers,
    })
  ).json();
  const auth2 = await post("returns/sources/" + issue2.movement.id, {
    reason: "Customer return",
    quantity: 1,
    requestId: randomUUID(),
  });
  await post("returns/" + auth2.id + "/post", {
    action: "HOLD",
    quantity: 1,
    effective: "2020-04-03",
    reason: "Inspect",
    requestId: randomUUID(),
  });
  const split = await order("Planned split", [7, 1]);
  await post("sales/orders/" + split.id + "/shipments", {
    requestId: randomUUID(),
    effective: "2020-04-04",
    lines: [{ lineId: split.lines[0].id, quantity: 2 }],
  });
  await page.goto("/");
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  await btn("Reports").click();
  const nav=page.getByRole("navigation",{name:"Workspace"});
  const labelStarts=await nav.getByRole("button").evaluateAll(buttons=>buttons.map(button=>{
    const text=Array.from(button.childNodes).find(node=>node.nodeType===Node.TEXT_NODE && node.textContent?.trim());
    if(!text)return null;
    const range=document.createRange();
    range.selectNodeContents(text);
    return Math.round(range.getBoundingClientRect().left);
  }));
  expect(labelStarts).not.toContain(null);
  expect(new Set(labelStarts).size).toBe(1);
  await page
    .getByRole("combobox", { name: "Report", exact: true })
    .selectOption("first-dispatch");
  await expect(btn("Percentage 50%")).toBeVisible();
  const splitRow = page.getByRole("row").filter({ hasText: "Planned split" });
  await splitRow.getByText("Evidence", { exact: true }).click();
  const splitLines = splitRow.getByRole("listitem");
  await expect(splitLines).toHaveCount(2);
  await expect(splitLines.filter({ hasText: "7 outstanding before dispatch" })).toContainText("2 dispatched");
  await expect(splitLines.filter({ hasText: "1 outstanding before dispatch" })).toContainText("0 dispatched");
  await btn("Complete 1").focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("row").filter({ hasText: "Planned split" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("row").filter({ hasText: "Complete" }),
  ).toHaveCount(1);
  const evidence = page.getByText("Evidence", { exact: true });
  await evidence.focus();
  await page.keyboard.press("Enter");
  for (const position of [1, 2]) {
    const line = page.getByRole("listitem").filter({ hasText: `Line ${position} · CUP` });
    await expect(line).toContainText("1 outstanding before dispatch");
    await expect(line).toContainText("1 dispatched (each)");
  }
  await page
    .getByRole("combobox", { name: "Report", exact: true })
    .selectOption("position");
  await btn("Edit minimum").click();
  await page.getByLabel("Minimum for CUP at Main").fill("3");
  await btn("Save minimum").click();
  // The editor closes after the write and report refresh complete.
  await expect(btn("Save minimum")).toBeHidden();
  await page
    .getByRole("combobox", { name: "Report", exact: true })
    .selectOption("below-minimum");
  await page
    .getByRole("combobox", { name: "Warehouse", exact: true })
    .selectOption(warehouseId);
  await page.getByLabel("Search", { exact: true }).fill("CUP");
  const row = page.getByRole("row").filter({ hasText: "CUP" });
  await expect(row).toContainText("CUP");
  expect((await row.locator("td").allTextContents()).slice(3, 10)).toEqual([
    "10",
    "2",
    "6",
    "2",
    "3",
    "1",
    "0",
  ]);
  const download = page.waitForEvent("download");
  await btn("Export selected report").click();
  const content = JSON.parse(
    await readFile((await (await download).path())!, "utf8"),
  );
  expect(content.rows[0].cells.shortfall).toBe(1);
  await btn("Stock").click();
  await btn("Back").click();
  await expect(page.getByLabel("Search", { exact: true })).toHaveValue("CUP");
  await expect(
    page.getByRole("combobox", { name: "Warehouse", exact: true }),
  ).toHaveValue(warehouseId);
  await page.screenshot({
    path: test.info().outputPath("reports-desktop.png"),
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await row.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("reports-narrow.png") });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("combobox", { name: "Report", exact: true })
    .selectOption("movements");
  await page
    .getByRole("combobox", { name: "SKU", exact: true })
    .selectOption(skuId);
  await btn("2020-04-04 10").focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: /Clear drill-down/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("row").filter({ hasText: "2020-04-04" }),
  ).toHaveCount(1);
  await page.route(
    "**/api/inventory/reports/movements?*reference=fail*",
    (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ message: "Temporary outage" }),
      }),
  );
  await page.getByLabel("Reference", { exact: true }).fill("fail");
  await expect(page.locator("main").getByRole("alert")).toContainText("Temporary outage");
  await page.unrouteAll({ behavior: "wait" });
  await btn("Retry report").click();
  await expect(
    page.getByText("No matching rows.", { exact: true }),
  ).toBeVisible();
});
