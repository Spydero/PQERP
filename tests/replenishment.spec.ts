import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("enable planning, review a purchase and follow its native draft", async ({
  page,
}) => {
  const api = page.request;
  const post = async (path: string, data: unknown, org?: string) => {
    const result = await api.post("/api/" + path, {
      data,
      headers: org ? { "X-Organization": org } : {},
    });
    expect(result.ok(), await result.text()).toBeTruthy();
    return result.json();
  };
  await post("auth/sign-up/email", {
    name: "Buyer",
    email: randomUUID() + "@example.test",
    password: randomUUID(),
  });
  const org = await post("organizations", {
    name: "Northstar Stationery",
    warehouse: "Main",
    currency: "INR",
    timezone: "Asia/Kolkata",
  });
  await post("catalog/skus", { name: "Blue mug", code: "MUG-BLUE" }, org.id);
  for (const [code, name] of [
    ["BLUE", "Cup"],
    ["BLUE-2", "Cup"],
    ["PEN", "Blue ink"],
  ]) {
    await post("catalog/skus", { code, name }, org.id);
  }
  await post("purchasing/suppliers", { name: "Riverbend Supply" }, org.id);
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const shot = async (name: string, width: number) => {
    await page.setViewportSize({ width, height: 880 });
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBeTruthy();
    if (process.env.PQERP_WALKTHROUGH === "1")
      await page.screenshot({
        path: "screenshots/" + name + ".png",
        fullPage: true,
      });
  };
  await page.goto("/");
  await click("Replenishment");
  await click("Policies");
  await page.locator("summary").filter({ hasText: "MUG-BLUE" }).click();
  await expect(
    page.getByRole("combobox", { name: "Policy", exact: true }),
  ).toHaveValue("disabled");
  await page
    .getByRole("combobox", { name: "Policy", exact: true })
    .selectOption("target");
  await page.getByLabel("Reorder below").fill("20");
  await page.getByLabel("Target", { exact: true }).fill("50");
  await shot("84-policies", 1280);
  await click("Save policy");
  await expect(
    page.locator("summary").filter({ hasText: "Reorder to target" }),
  ).toBeVisible();
  await click("Overview");
  const picker = page.getByRole("combobox", { name: "Search SKU or product" });
  const count = page
    .locator(".report-metric")
    .filter({ hasText: "Items requiring replenishment" })
    .locator("strong");
  await picker.fill("bLuE");
  await expect(page.getByRole("listbox").getByRole("option")).toHaveText([
    "BLUE · Cup",
    "BLUE-2 · Cup",
    "MUG-BLUE · Blue mug",
    "PEN · Blue ink",
  ]);
  await shot("86-sku-picker", 1280);
  await picker.press("ArrowDown");
  await picker.press("Enter");
  await expect(count).toHaveText("0");
  await picker.fill("no such product");
  await expect(page.getByText("No matching products")).toBeVisible();
  await expect(page.locator(".rp-applied")).toContainText("BLUE · Cup");
  await picker.fill("blue MUG");
  await expect(count).toHaveText("0");
  await page.getByRole("option", { name: "MUG-BLUE · Blue mug" }).click();
  await expect(count).toHaveText("1");
  await click("Policies");
  await expect(page.locator(".rp summary")).toHaveCount(1);
  await click("All SKUs");
  await expect(page.locator(".rp summary")).toHaveCount(4);
  await click("Overview");
  await picker.fill("blue mug");
  await picker.press("Enter");
  await shot("81-replenishment", 1280);
  const guide = page.locator("summary").filter({ hasText: "How counts work" });
  const explanation = page.getByText(/Each SKU counts once/);
  await expect(explanation).toBeHidden();
  await page.setViewportSize({ width: 320, height: 880 });
  await guide.press("Enter");
  await expect(explanation).toBeVisible();
  await shot("81a-count-guide", 320);
  await guide.press("Space");
  await expect(explanation).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 880 });
  await expect(
    page.getByText("Below minimum stock", { exact: true }),
  ).toHaveCount(2);
  await page
    .locator(".report-metric")
    .filter({ hasText: "Below minimum stock" })
    .click();
  const filter = page.getByRole("combobox", { name: "Show" });
  await expect(filter.locator("option:checked")).toHaveText(
    "Below minimum stock",
  );
  await expect(page.getByText("No items meet this condition.")).toBeVisible();
  await filter.selectOption({ label: "Items requiring replenishment" });
  await page.locator("summary").filter({ hasText: "MUG-BLUE" }).click();
  await shot("82-planning-mobile", 390);
  await shot("82a-planning-narrow", 320);
  await click("Add to worksheet");
  await click("Procurement (1)");
  await page
    .getByRole("combobox", { name: "Supplier", exact: true })
    .selectOption({ label: "Riverbend Supply" });
  await expect(page.getByLabel("Purchase quantity")).toHaveValue("50");
  await page.getByLabel("Unit price (INR)").fill("125");
  await page.getByLabel(/Riverbend Supply · Main/).fill("PO-1101");
  await shot("83-procurement", 1280);
  await shot("83a-procurement-mobile", 390);
  await click("Create purchase drafts");
  await expect(page.getByText("Created purchase drafts")).toBeVisible();
  await click("History");
  await expect(
    page.locator("summary").filter({ hasText: "purchase" }),
  ).toBeVisible();
  await page.locator("summary").filter({ hasText: "purchase" }).first().click();
  await shot("85-planning-history", 1280);
  await click("Procurement");
  await click("PO-1101");
  await expect(page.getByText("Draft", { exact: true }).first()).toBeVisible();
  await click("Replenishment");
  await click("Overview");
  const card = page
    .locator(".report-metric")
    .filter({ hasText: "Awaiting delivery" });
  await expect(card.locator("strong")).toHaveText("0");
  const orders = await (
    await api.get("/api/purchasing/orders", {
      headers: { "X-Organization": org.id },
    })
  ).json();
  const po = orders.find(
    (o: { reference: string }) => o.reference === "PO-1101",
  );
  const route = "purchasing/orders/" + po.id;
  await post(route + "/confirm", {}, org.id);
  await click("Refresh");
  await expect(card.locator("strong")).toHaveText("1");
  const receive = (quantity: number) =>
    post(
      route + "/deliveries",
      {
        requestId: randomUUID(),
        received: "2026-12-01",
        reference: "Delivery-" + quantity,
        lines: [{ lineId: po.lines[0].id, quantity, cost: "125" }],
      },
      org.id,
    );
  await receive(20);
  await click("Refresh");
  await expect(count).toHaveText("0");
  await expect(card.locator("strong")).toHaveText("1");
  await shot("87-awaiting-delivery", 1280);
  await card.click();
  await expect(filter.locator("option:checked")).toHaveText(
    "Awaiting delivery",
  );
  await expect(page.locator(".rp summary")).toContainText(
    "Awaiting delivery 30 each",
  );
  await shot("88-awaiting-mobile", 390);
  await expect(page.locator(".rp summary")).toContainText("Required 0 each");
  await receive(30);
  await click("Refresh");
  await expect(page.getByText("No items meet this condition.")).toBeVisible();
  await click("Overview");
  await expect(card.locator("strong")).toHaveText("0");
  await expect(card).toContainText("SKU and warehouse pairs");
  await post("catalog/skus", { code: "CHAIR", name: "Chair" }, org.id);
  await page.reload();
  await click("Replenishment");
  await click("Planning");
  await picker.fill("chair");
  await expect(page.getByRole("listbox").getByRole("option")).toHaveText("CHAIR");
  await picker.press("Enter");
  const disabled = page.locator(".rp summary").filter({ hasText: "CHAIR" });
  await expect(disabled).toContainText("Disabled");
  await expect(disabled).not.toContainText("Required");
  await disabled.press("Enter");
  await expect(page.getByText("Open stock")).toBeVisible();
});

import { createOperator } from "./staff";

test("source grants, separate actions and revocation apply on direct requests", async ({
  request: owner,
  page,
}) => {
  const api = page.request;
  await owner.post("/api/auth/sign-up/email", {
    data: {
      name: "Owner",
      email: randomUUID() + "@example.test",
      password: randomUUID(),
    },
  });
  const org = await (
    await owner.post("/api/organizations", {
      data: {
        name: "Access",
        warehouse: "Main",
        currency: "INR",
        timezone: "UTC",
      },
    })
  ).json();
  const headers = { "X-Organization": org.id };
  const staff = await createOperator(owner, api, headers);
  const url = "/api/inventory/reports/replenishment";
  async function assign(name: string, rights: string[]) {
    const role = await owner.post("/api/organizations/access/roles", {
      headers,
      data: { name, rights, revision: 0 },
    });
    expect(role.ok()).toBeTruthy();
    expect(
      (
        await owner.put("/api/organizations/access/members/" + staff.id, {
          headers,
          data: { accessRoleId: (await role.json()).id },
        })
      ).ok(),
    ).toBeTruthy();
  }
  await assign("Planning reader", [
    "inventory.view",
    "sales.view",
    "purchasing.view",
  ]);
  expect((await api.get(url, { headers })).status()).toBe(200);
  expect((await api.put(url + "/policy", { headers, data: {} })).status()).toBe(
    403,
  );
  expect(
    (await api.post(url + "/drafts", { headers, data: {} })).status(),
  ).toBe(403);
  await assign("Stock reader", ["inventory.view"]);
  expect((await api.get(url, { headers })).status()).toBe(403);
  expect((await api.get(url + "/history", { headers })).status()).toBe(403);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Inventory", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Replenishment" })).toHaveCount(
    0,
  );
});
