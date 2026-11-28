import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";

test("reserve five mugs, ship three, trace the issue and cancel two", async ({
  page,
}, info) => {
  const api = page.request;
  expect(
    (
      await api.post("/api/auth/sign-up/email", {
        data: {
          name: "Mira",
          email: randomUUID() + "@example.test",
          password: randomUUID(),
        },
      })
    ).ok(),
  ).toBe(true);
  const org = await (
    await api.post("/api/organizations", {
      data: {
        name: "Northstar Stationery",
        warehouse: "Main",
        timezone: "Asia/Kolkata",
        currency: "INR",
      },
    })
  ).json();
  const headers = { "X-Organization": org.id };
  const memberships = await (
    await api.get("/api/organizations", { headers })
  ).json();
  const warehouseId = memberships[0].organization.warehouses[0].id;
  const sku = await (
    await api.post("/api/catalog/skus", {
      headers,
      data: { name: "Blue mug", code: "MUG-BLUE" },
    })
  ).json();
  expect(
    (
      await api.post("/api/inventory/entries", {
        headers,
        data: {
          warehouseId,
          skuId: sku.id,
          kind: "OPENING",
          unitCost: "125",
          effective: "2020-04-01",
          quantity: 7,
          requestId: randomUUID(),
          reason: "Approved opening count",
        },
      })
    ).ok(),
  ).toBe(true);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await button("Sales").click();
  await button("Add customer").click();
  await page.getByLabel("Customer name").fill("Riverbend Books");
  await button("Save customer").click();
  await button("New sales order").click();
  await page.getByLabel("Order reference").fill("SO-1001");
  await page
    .getByRole("combobox", { name: "SKU", exact: true })
    .selectOption(sku.id);
  await page.getByLabel("Ordered quantity").fill("5");
  await page.getByLabel("Unit price").fill("175");
  await button("Save order draft").click();
  await button("Confirm sales order").click();
  await expect(page.locator(".status")).toHaveText("Confirmed");
  await button("Ship items").click();
  await page.getByLabel("Shipment reference").fill("SHIP-001");
  await page.getByLabel(/Line 1 · MUG-BLUE/).fill("3");
  await button("Post shipment").click();
  await expect(page.locator(".status")).toHaveText("Partially shipped");
  const shot = (file: string) => page.screenshot({
    path: process.env.PQERP_WALKTHROUGH === "1" ? "screenshots/" + file : info.outputPath(file),
    fullPage: true,
  });
  await shot("36-partial-sales-shipment.png");
  await button("View issue · line 1").click();
  await button("SO-1001 · line 1").click();
  await button("Cancel quantities").click();
  await page
    .getByLabel("Reason for cancellation")
    .fill("Customer reduced order");
  await page.getByLabel(/Line 1 · MUG-BLUE/).fill("2");
  await button("Confirm cancellation").click();
  await expect(page.locator(".status")).toHaveText("Closed");
  await button("View issue · line 1").click();
  await button("Authorize return").click();
  await page.getByLabel("Reason for return").fill("Customer returned one mug");
  await button("Confirm authorization").click();
  await page.getByLabel("Condition or dispatch note").fill("Awaiting inspection");
  await button("Post return receipt").click();
  await expect(page.getByText("1 in Returns Hold", {exact:true})).toBeVisible();
  await shot("37-returns-hold.png");
  await page.getByLabel("Condition or dispatch note").fill("Mug inspected and saleable");
  await button("Post disposition").click();
  await expect(page.getByText(/Released from Returns Hold/)).toBeVisible();
  await button("Authorize return").click();
  await page.getByLabel("Reason for return").fill("Second mug arrived damaged");
  await button("Confirm authorization").click();
  await page.getByLabel("Condition or dispatch note").fill("Chipped rim");
  await button("Post return receipt").click();
  await page.getByLabel("Return action").selectOption("DISPOSE");
  await page.getByLabel("Condition or dispatch note").fill("Inspected and unsuitable for sale");
  await button("Post disposition").click();
  await expect(page.getByText(/Written off from Returns Hold/)).toBeVisible();
  await shot("38-customer-return-dispositions.png");
  await button("Inventory").click();
  await expect(page.locator(".balance")).toContainText(
    "Reserved 0 · Available 5",
  );
});
