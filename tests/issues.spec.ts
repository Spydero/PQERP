import { createOperator } from "./staff";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("post and trace a direct stock issue through daily closes", async ({ page, browser }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Issue verifier");
  await page.getByLabel("Email", { exact: true }).fill(`${randomUUID()}@example.test`);
  await page.getByLabel("Password").fill(randomUUID());
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("button", { name: "Create an organization" }).click();
  await page.getByLabel("Organization name").fill("Direct issue verification");
  await page.getByLabel("First warehouse").fill("Main");
  await page.getByLabel("Stock-cost currency").fill("INR");
  await page.getByLabel("Business time zone").fill("Asia/Kolkata");
  await page.getByRole("button", { name: "Create organization", exact: true }).click();
  await page.getByRole("button", { name: "Create SKU", exact: true }).click();
  await page.getByLabel("Product name").fill("Travel mug");
  await page.getByLabel("SKU code").fill("MUG-BLUE");
  await page.getByRole("button", { name: "Create SKU", exact: true }).click();
  await page.getByRole("button", { name: "Receive stock" }).click();
  await page.getByLabel("Quantity (each)").fill("10");
  await page.getByLabel("Unit inventory cost").fill("100");
  await page.getByLabel("Received date").fill("2020-04-06");
  await page.getByLabel("Packing-slip reference").fill("DEL-001");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.getByRole("button", { name: "Post receipt" }).click();
  await page.getByRole("button", { name: "View stock movements" }).click();
  await expect(page.locator(".balance strong")).toHaveText("10 each");

  await page.getByRole("button", { name: "Issue stock" }).click();
  await page.getByLabel("Quantity", { exact: true }).fill("2");
  await page.getByLabel("Issue date").fill("2020-04-07");
  await page.getByLabel("Reason", { exact: true }).selectOption("INTERNAL_USE");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.locator(".status")).toHaveText("Draft");
  await page.getByRole("button", { name: "Edit draft" }).click();
  await page.getByLabel("Quantity", { exact: true }).fill("3");
  await page.getByLabel("Reason", { exact: true }).selectOption("DISPLAY_SAMPLE");
  await page.getByLabel("Note").fill("Showroom display");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Quantity: 2 → 3")).toBeVisible();
  await expect(page.getByText("Reason: Internal use → Display / sample")).toBeVisible();
  await page.getByRole("button", { name: "View stock movements" }).click();
  await expect(page.locator(".balance strong")).toHaveText("10 each");
  await page.getByRole("button", { name: "Issues", exact: true }).click();
  await page.getByRole("button", { name: /MUG-BLUE.*Display/ }).click();
  await page.route("**/api/inventory/issues/*/post", async (route) => {
    const committed = await route.fetch();
    expect(committed.ok()).toBeTruthy();
    await route.abort();
  }, { times: 1 });
  await page.getByRole("button", { name: "Post issue" }).click();
  await expect(page.locator("main p[role=alert]")).toBeVisible();
  await page.getByRole("button", { name: "Reload issue" }).click();
  await expect(page.locator(".status")).toHaveText("Posted");
  await expect(page.getByText("Issue posted", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "View stock movements" }).click();
  await page.getByLabel("Balance through").fill("2020-04-06");
  await expect(page.locator(".balance strong")).toHaveText("10 each");
  await page.getByLabel("Balance through").fill("2020-04-07");
  await expect(page.locator(".balance strong")).toHaveText("7 each");
  await expect(page.getByRole("cell", { name: "-3", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Issue · Display / sample" }).click();
  await expect(page.getByText("Showroom display", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "View stock movements" }).click();
  await expect(page.getByLabel("Balance through")).toHaveValue("2020-04-07");
  await page.getByRole("button", { name: "DEL-001" }).click();
  await expect(page.getByRole("heading", { name: /Receipt/i }).first()).toBeVisible();

  // A stale review must be refreshed before the historical shortage can be evaluated.
  await page.getByRole("button", { name: "Inventory", exact: true }).click();
  await page.getByRole("button", { name: "Issue stock" }).click();
  await page.getByLabel("Quantity", { exact: true }).fill("8");
  await page.getByLabel("Issue date").fill("2020-04-06");
  await page.getByLabel("Reason", { exact: true }).selectOption("INTERNAL_USE");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.locator(".status")).toHaveText("Draft");

  const memberships = await (await page.request.get("/api/organizations")).json();
  const orgId = memberships[0].organization.id;
  const headers = { "X-Organization": orgId };
  const drafts = await (await page.request.get("/api/inventory/issues", { headers })).json();
  const draft = drafts.find((issue: { postedAt: string | null }) => !issue.postedAt);
  const path = "/api/inventory/issues/" + draft.id;
  const fields = {
    skuId: draft.skuId, warehouseId: draft.warehouseId, issued: "2020-04-06",
    reason: "INTERNAL_USE", quantity: 9, revision: draft.revision,
  };
  expect((await page.request.put(path, { headers, data: fields })).ok()).toBeTruthy();
  await page.getByRole("button", { name: "Post issue" }).click();
  await expect(page.locator("main p[role=alert]")).toHaveText(/Issue has changed/);
  await page.getByRole("button", { name: "Reload issue" }).click();
  await expect(page.getByText("9 each", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Post issue" }).click();
  await expect(page.locator("main p[role=alert]")).toHaveText(/2020-04-07.*Available: 7 each.*Requested: 9 each/);
  await expect(page.locator(".status")).toHaveText("Draft");
  await page.getByRole("button", { name: "View stock movements" }).click();
  await expect(page.locator(".balance strong")).toHaveText("7 each");
  await page.getByRole("button", { name: "Issues", exact: true }).click();
  await page.getByRole("button", { name: /9 each/ }).click();
  await page.getByRole("button", { name: "Edit draft" }).click();
  await page.getByLabel("Quantity", { exact: true }).fill("7");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("7 each", { exact: true })).toBeVisible();

  const operator = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const user = await createOperator(page.request, operator.request, headers);
    const operatorPage = await operator.newPage();
    await operatorPage.goto("/");
    await operatorPage.getByRole("button", { name: "Issues", exact: true }).click();
    await operatorPage.getByRole("button", { name: /7 each/ }).click();
    await expect(operatorPage.locator(".status")).toHaveText("Draft");
    expect((await page.request.delete("/api/organizations/members/" + user.id, { headers, data: {} })).ok()).toBeTruthy();
    await operatorPage.getByRole("button", { name: "Post issue" }).click();
    await expect(operatorPage.locator("main p[role=alert]")).toHaveText(/Sign in to continue/);
  } finally {
    await operator.close();
  }
  await expect(page.locator(".status")).toHaveText("Draft");
  await page.getByRole("button", { name: "Post issue" }).click();
  await expect(page.locator(".status")).toHaveText("Posted");
  await page.getByRole("button", { name: "View stock movements" }).click();
  await expect(page.locator(".balance strong")).toHaveText("0 each");
});
