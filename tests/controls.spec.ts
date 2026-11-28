import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("review an opening and count, cancel a draft and reopen an unused warehouse", async ({ page }) => {
  const signup = await page.request.post("/api/auth/sign-up/email", {
    data: { name: "Stock manager", email: randomUUID() + "@example.test", password: randomUUID() },
  });
  expect(signup.ok()).toBeTruthy();
  const org = await (await page.request.post("/api/organizations", {
    data: { name: "Count review", warehouse: "Main", timezone: "Asia/Kolkata", currency: "INR" },
  })).json();
  const headers = { "X-Organization": org.id };
  await page.request.post("/api/catalog/skus", { headers, data: { name: "Travel mug", code: "MUG" } });
  await page.goto("/");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Opening balance").click();
  await page.getByLabel("Effective date").fill("2020-03-01");
  await page.getByLabel("Opening quantity").fill("4");
  await page.getByLabel("Opening unit cost").fill("100");
  await page.getByLabel("Approved opening record reference").fill("Sheet 1");
  await button("Review entry").click();
  await button("Post opening balance").click();
  await expect(page.locator(".balance strong")).toHaveText("4 each");
  await button("Physical count").click();
  await page.getByLabel("Effective date").fill("2020-03-02");
  await page.getByLabel("Observed closing quantity").fill("3");
  await page.getByLabel("Reason", { exact: true }).fill("Shelf count");
  await button("Review entry").click();
  await expect(page.getByText(/Expected closing stock: 4/)).toContainText("-1");
  await expect(page.getByText(/Posting this end-of-day count/)).toContainText("at Main through 2020-03-02");
  await button("Post physical count").click();
  await expect(page.locator(".balance strong")).toHaveText("3 each");
  await button("Receive stock").click();
  await page.getByLabel("Quantity (each)").fill("1");
  await page.getByLabel("Unit inventory cost").fill("100");
  await page.getByLabel("Received date").fill("2020-03-03");
  await button("Save draft").click();
  await button("Cancel draft").click();
  await page.getByLabel("Cancellation reason").fill("Duplicate draft");
  await button("Confirm cancellation").click();
  await expect(page.locator(".status")).toHaveText("Cancelled");
  await expect(button("Post receipt")).toHaveCount(0);
  await button("Warehouses").click();
  await page.getByLabel("Warehouse name").fill("Mistyped location");
  await button("Add warehouse").click();
  page.on("dialog", d => d.accept());
  await button("Manage warehouse Mistyped location").click();
  await button("Deactivate warehouse").click();
  await expect(button("Manage warehouse Mistyped location")).toHaveCount(0);
  await page.getByLabel("Warehouse status").selectOption("inactive");
  await button("Manage warehouse Mistyped location").click();
  await button("Reactivate warehouse").click();
  await page.getByLabel("Warehouse status").selectOption("active");
  await expect(button("View stock at Mistyped location")).toBeVisible();
});
