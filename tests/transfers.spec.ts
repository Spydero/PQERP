import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("move three of seven mugs and open the same transfer from either warehouse", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Transfer verifier");
  await page.getByLabel("Email", { exact: true }).fill(`${randomUUID()}@example.test`);
  await page.getByLabel("Password").fill(randomUUID());
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("button", { name: "Create an organization" }).click();
  await page.getByLabel("Organization name").fill("Transfer verification");
  await page.getByLabel("First warehouse").fill("Main");
  await page.getByLabel("Stock-cost currency").fill("INR");
  await page.getByLabel("Business time zone").fill("Asia/Kolkata");
  await page.getByRole("button", { name: "Create organization", exact: true }).click();
  await page.getByRole("button", { name: "Create SKU", exact: true }).click();
  await page.getByLabel("Product name").fill("Travel mug");
  await page.getByLabel("SKU code").fill("MUG-BLUE");
  await page.getByRole("button", { name: "Create SKU", exact: true }).click();
  await page.getByRole("button", { name: "Receive stock" }).click();
  await page.getByLabel("Quantity (each)").fill("7");
  await page.getByLabel("Unit inventory cost").fill("100");
  await page.getByLabel("Received date").fill("2020-04-06");
  await page.getByLabel("Packing-slip reference").fill("DEL-001");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.getByRole("button", { name: "Post receipt" }).click();
  await page.getByRole("button", { name: "View stock movements" }).click();
  await expect(page.locator(".balance strong")).toHaveText("7 each");

  await page.getByRole("button", { name: "Warehouses", exact: true }).click();
  await page.getByLabel("Warehouse name").fill("Showroom");
  await page.getByRole("button", { name: "Add warehouse" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Showroom" })).toBeVisible();
  await expect(page.getByRole("button", { name: /remove|delete/i })).toHaveCount(0);
  const [{ organization }] = await (await page.request.get("/api/organizations")).json();
  const showroom = organization.warehouses.find((w: { name: string }) => w.name === "Showroom");
  const response = await page.request.delete("/api/organizations/warehouses/" + showroom.id, {
    headers: { "X-Organization": organization.id }, data: {},
  });
  expect(response.status()).toBe(404);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "View stock at Showroom" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "View stock at Showroom" }).click();
  await expect(page.locator(".balance")).toContainText("Showroom");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Warehouses" })).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.locator(".balance")).toContainText("Main");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("button", { name: "Transfer stock" }).click();
  await page.getByLabel("From warehouse").selectOption({ label: "Main" });
  await page.getByLabel("To warehouse").selectOption({ label: "Showroom" });
  await page.getByLabel("Quantity", { exact: true }).fill("3");
  await page.getByLabel("Transfer date").fill("2020-04-07");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.locator(".status")).toHaveText("Draft");
  const transferId = await page.locator("dt", { hasText: "Transfer ID" }).locator("+ dd").innerText();
  await page.getByRole("button", { name: "View source movements" }).click();
  await expect(page.locator(".balance strong")).toHaveText("7 each");
  await page.getByRole("combobox", { name: "Warehouse", exact: true }).selectOption({ label: "Showroom" });
  await expect(page.locator(".balance strong")).toHaveText("0 each");
  await page.getByRole("button", { name: "Transfers", exact: true }).click();
  await page.getByRole("button", { name: /MUG-BLUE.*Main.*Showroom/ }).click();
  await page.getByRole("button", { name: "Post transfer" }).click();
  await expect(page.locator(".status")).toHaveText("Posted");
  const events = page.locator(".audit-event");
  await expect(events).toHaveCount(2);
  for (const width of [1280, 768, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const [created, posted] = await events.evaluateAll(rows => rows.map(row =>
      Array.from(row.children, cell => {
        const { x, y, right, bottom } = cell.getBoundingClientRect();
        return { x, y, right, bottom };
      })
    ));
    expect(posted.map(cell => cell.x)).toEqual(created.map(cell => cell.x));
    for (const cells of [created, posted]) {
      const [action, actor, timestamp] = cells;
      if (width === 390) {
        expect(actor.y).toBeGreaterThanOrEqual(action.bottom);
        expect(timestamp.y).toBeGreaterThanOrEqual(actor.bottom);
      } else {
        expect(actor.x).toBeGreaterThan(action.right);
        expect(timestamp.x).toBeGreaterThan(actor.right);
      }
      expect(timestamp.right).toBeLessThanOrEqual(width);
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("button", { name: "Warehouses", exact: true }).click();
  await page.getByRole("button", { name: "Manage warehouse Showroom" }).click();
  const manage = page.getByRole("dialog", { name: "Manage warehouse" });
  const input = manage.getByLabel("Warehouse name");
  await input.fill(" mAiN ");
  await manage.getByRole("button", { name: "Save name" }).click();
  await expect(manage.getByRole("alert")).toBeVisible();
  await input.fill(" Gallery ");
  await manage.getByRole("button", { name: "Save name" }).click();
  await expect(manage).toHaveCount(0);
  await page.getByRole("button", { name: "Manage warehouse Gallery" }).click();
  await expect(manage.getByText("Showroom → Gallery")).toBeVisible();
  await expect(manage.getByText(/Transfer verifier/)).toBeVisible();
  await manage.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Transfers", exact: true }).click();
  await page.getByRole("button", { name: /MUG-BLUE.*Main.*Gallery/ }).click();
  await expect(page.getByText(transferId, { exact: true })).toBeVisible();
  await expect(page.getByText("Gallery", { exact: true })).toBeVisible();
  for (const [side, warehouse, balance, leg] of [
    ["source", "Main", "4 each", "-3"],
    ["destination", "Gallery", "3 each", "+3"],
  ]) {
    await page.getByRole("button", { name: "View " + side + " movements" }).click();
    await expect(page.locator(".balance")).toContainText(warehouse);
    await expect(page.locator(".balance strong")).toHaveText(balance);
    const row = page.getByRole("row").filter({ has: page.getByRole("cell", { name: leg, exact: true }) });
    await row.getByRole("button", { name: "Transfer · " + transferId }).click();
    await expect(page.getByText(transferId, { exact: true })).toBeVisible();
    await expect(page.getByText("Transfer posted", { exact: true })).toHaveCount(1);
  }
});
