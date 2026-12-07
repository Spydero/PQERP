import { createOperator } from "./staff";
import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("receive, trace and protect a posted delivery", async ({
  page,
  playwright,
  baseURL,
}) => {
  const email = randomUUID() + "@example.test";
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Inventory owner");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password").fill(randomUUID());
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await page.getByRole("button", { name: "Create an organization" }).click();
  await page.getByLabel("Organization name").fill("Receipt verification");
  await page.getByLabel("First warehouse").fill("Main");
  await page.getByLabel("Stock-cost currency").fill("INR");
  await page.getByLabel("Business time zone").fill("Asia/Kolkata");
  await page
    .getByRole("button", { name: "Create organization", exact: true })
    .click();
  await page.getByRole("button", { name: "Create SKU", exact: true }).click();
  await page.getByLabel("Product name").fill("Travel mug");
  await page.getByLabel("SKU code").fill("mug-blue");
  await page.getByRole("button", { name: "Create SKU", exact: true }).click();
  await expect(page.locator(".balance strong")).toHaveText("0 each");
  await page.route("**/api/inventory/stock?**", route => route.fulfill({
    status: 500, contentType: "application/json", body: JSON.stringify({message:"Request failed."}),
  }), {times:1});
  await page.getByLabel("Balance through").fill("2020-04-06");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Couldn’t load the stock balance and movement history");
  await expect(page.locator(".balance")).toHaveCount(0);
  await page.getByRole("button",{name:"Retry inventory"}).click();
  await expect(page.locator(".balance strong")).toHaveText("0 each");
  await page.getByLabel("Balance through").fill("");
  await page.getByRole("button", {name:"Warehouses",exact:true}).click();
  await page.getByLabel("Warehouse name").fill("Showroom");
  await page.getByRole("button",{name:"Add warehouse"}).click();
  await expect(page.getByRole("listitem").filter({hasText:"Showroom"})).toBeVisible();
  await page.getByRole("button",{name:"Receipts",exact:true}).click();
  await page.getByRole("button", { name: "Receive stock" }).click();
  await expect(page.getByRole("heading", {name:"Receive stock", exact:true})).toHaveCount(1);
  const quantity = page.getByLabel("Quantity (each)");
  const cost = page.getByLabel("Unit inventory cost");
  const desktop = page.viewportSize()!;
  const quantityBox = (await quantity.boundingBox())!;
  const costBox = (await cost.boundingBox())!;
  expect(quantityBox.y).toBe(costBox.y);
  expect(quantityBox.height).toBe(costBox.height);
  await page.setViewportSize({width:390, height:844});
  expect((await cost.boundingBox())!.y).toBeGreaterThan((await quantity.boundingBox())!.y + quantityBox.height);
  await page.setViewportSize(desktop);
  const destination = page.getByRole("combobox",{name:"Receiving warehouse"});
  await expect(destination.locator("option:checked")).toHaveText("Main");
  await destination.selectOption({label:"Showroom"});
  await page.getByLabel("Quantity (each)").fill("10");
  await page.getByLabel("Unit inventory cost").fill("120");
  await page.getByLabel("Received date").fill("2020-04-06");
  await page.getByLabel("Packing-slip reference").fill("DEL-001");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.locator(".status")).toHaveText("Draft");
  await expect(page.getByText("Draft created", { exact: true })).toBeVisible();
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 880 });
    const post = await page.getByRole("button", { name: "Post receipt" }).boundingBox();
    const cancel = await page.getByRole("button", { name: "Cancel draft" }).boundingBox();
    expect(cancel!.y - post!.y - post!.height).toBeGreaterThanOrEqual(12);
    if (process.env.PQERP_WALKTHROUGH === "1")
      await page.screenshot({ path: `screenshots/07-draft-actions-${width}.png`, fullPage: true });
  }
  await page.getByRole("button", { name: "Cancel draft" }).click();
  await page.getByRole("button", { name: "Keep draft" }).click();
  await page.setViewportSize({ width: 1280, height: 880 });
  for (const [before, after] of [
    ["120", "125"],
    ["125", "125.5"],
  ]) {
    await page.getByRole("button", { name: "Edit draft" }).click();
    await page.getByLabel("Unit inventory cost").fill(after);
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(
      page.getByText("Unit cost: INR " + before + " → INR " + after, {
        exact: true,
      }),
    ).toBeVisible();
  }
  await page.getByRole("button", { name: "Post receipt" }).click();
  await expect(page.locator(".status")).toHaveText("Posted");
  await expect(page.getByText("Receipt posted", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "View stock movements" }).click();
  await expect(page.locator(".balance")).toContainText("Showroom");
  await expect(page.locator(".balance strong")).toHaveText("10 each");
  await page.getByRole("button", { name: "DEL-001" }).click();
  await expect(page.getByText("2020-04-06", { exact: true })).toBeVisible();

  const [{ organization }] = await (
    await page.request.get("/api/organizations")
  ).json();
  const headers = {
    "X-Organization": organization.id,
    "Content-Type": "application/json",
  };
  const receipts = "/api/inventory/receipts";
  const [first] = await (await page.request.get(receipts, { headers })).json();
  const payload = {
    warehouseId: first.warehouseId,
    skuId: first.skuId,
    received: "2020-04-07",
    cost: "130.00",
    quantity: 4,
  };
  const create = async (data: object) =>
    page.request.post(receipts, { headers, data });
  const post = async (id: string, revision: number) =>
    page.request.post(receipts + "/" + id + "/post", {
      headers,
      data: { revision },
    });
  const stock = async (cutoff?: string) =>
    (
      await page.request.get("/api/inventory/stock", {
        headers,
        params: {
          warehouseId: first.warehouseId,
          skuId: first.skuId,
          ...(cutoff ? { cutoff } : {}),
        },
      })
    ).json();
  expect(
    (
      await page.request.post("/api/catalog/skus", {
        headers,
        data: { name: "Duplicate", code: " mug-blue " },
      })
    ).status(),
  ).toBe(409);
  expect((await create({ ...payload, quantity: 0 })).status()).toBe(422);
  expect((await create({ ...payload, cost: "-1" })).status()).toBe(422);
  const second = await (await create({ ...payload, quantity: 2 })).json();
  expect(
    (
      await page.request.put(receipts + "/" + second.id, {
        headers,
        data: { ...payload, revision: 1 },
      })
    ).ok(),
  ).toBeTruthy();
  expect((await post(second.id, 1)).status()).toBe(409);
  const results = await Promise.all([
    post(second.id, 2),
    post(second.id, 2),
    post(second.id, 2),
  ]);
  for (const response of results) {
    expect(response.ok()).toBeTruthy();
    const result = await response.json();
    expect(result.id).toBe(second.id);
    expect(
      result.events.filter(
        (e: { action: string }) => e.action === "receipt.posted",
      ),
    ).toHaveLength(1);
  }
  expect((await stock()).onHand).toBe(14);
  expect((await stock()).movements).toHaveLength(2);
  expect((await stock("2020-04-06")).onHand).toBe(10);
  expect(
    (
      await page.request.put(receipts + "/" + first.id, {
        headers,
        data: { ...payload, revision: 1 },
      })
    ).status(),
  ).toBe(409);
  const future = await (
    await create({ ...payload, received: "2099-01-01" })
  ).json();
  expect((await post(future.id, 1)).status()).toBe(422);
  const other = await playwright.request.newContext({
    baseURL,
  });
  const operatorEmail = randomUUID() + "@example.test";
  const signup = await other.post("/api/auth/sign-up/email", {
    data: { name: "Operator", email: operatorEmail, password: randomUUID() },
  });
  expect(signup.ok()).toBeTruthy();

  const tenant = await (
    await other.post("/api/organizations", {
      data: {
        name: "Other warehouse operator",
        warehouse: "Other",
        currency: "USD",
        timezone: "UTC",
      },
    })
  ).json();
  const otherHeaders = { ...headers, "X-Organization": tenant.id };
  expect(
    (
      await other.get(receipts + "/" + first.id, { headers: otherHeaders })
    ).status(),
  ).toBe(404);
  expect(
    (
      await other.post(receipts, { headers: otherHeaders, data: payload })
    ).status(),
  ).toBe(404);
  expect(
    (await other.get(receipts + "/" + first.id, { headers })).status(),
  ).toBe(403);
  const operator = await createOperator(page.request, other, headers);
  const draft = await (
    await other.post(receipts, { headers, data: payload })
  ).json();
  expect(
    (
      await other.post(receipts + "/" + draft.id + "/post", {
        headers,
        data: { revision: 1 },
      })
    ).ok(),
  ).toBeTruthy();
  const revoked = await (
    await other.post(receipts, { headers, data: payload })
  ).json();
  expect(
    (
      await page.request.delete("/api/organizations/members/" + operator.id, {
        headers,
        data: {},
      })
    ).ok(),
  ).toBeTruthy();
  expect(
    (
      await other.post(receipts + "/" + revoked.id + "/post", {
        headers,
        data: { revision: 1 },
      })
    ).status(),
  ).toBe(401);
  expect((await stock()).onHand).toBe(18);
  await other.dispose();
});
