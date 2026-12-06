import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createOperator } from "./staff";

test("inventory viewers can select stock without catalogue or posting grants", async ({
  request: owner,
  page,
}) => {
  const api = page.request;
  const root = "/api/organizations";
  expect(
    (
      await owner.post("/api/auth/sign-up/email", {
        data: {
          name: "Owner",
          email: randomUUID() + "@example.test",
          password: randomUUID(),
        },
      })
    ).ok(),
  ).toBeTruthy();
  async function organization(name: string) {
    const response = await owner.post(root, {
      data: { name, warehouse: "Main", currency: "INR", timezone: "UTC" },
    });
    expect(response.ok()).toBeTruthy();
    return { "X-Organization": (await response.json()).id };
  }
  const other = await organization("Other");
  await owner.post("/api/catalog/skus", {
    headers: other,
    data: { name: "Private", code: "PRIVATE" },
  });
  const headers = await organization("Inventory");
  const staff = await createOperator(owner, api, headers);
  async function assign(name: string, rights: string[]) {
    const role = await owner.post(root + "/access/roles", {
      headers,
      data: { name, rights, revision: 0 },
    });
    expect(role.ok()).toBeTruthy();
    expect(
      (
        await owner.put(root + "/access/members/" + staff.id, {
          headers,
          data: { accessRoleId: (await role.json()).id },
        })
      ).ok(),
    ).toBeTruthy();
  }
  await assign("Reader", [
    "inventory.view",
    "returns.view",
    "returns.returnApproval",
  ]);
  const list = "/api/inventory/skus";
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Inventory", exact: true }),
  ).toBeVisible();
  await expect(button("Create SKU")).toHaveCount(0);
  await expect(page.getByText("No inventory yet")).toBeVisible();
  expect(await (await api.get(list, { headers })).json()).toEqual([]);
  const sku = await (
    await owner.post("/api/catalog/skus", {
      headers,
      data: { name: "Mug", code: "A" },
    })
  ).json();
  const zero = await (
    await owner.post("/api/catalog/skus", {
      headers,
      data: { name: "Book", code: "B" },
    })
  ).json();
  const memberships = await (await owner.get(root)).json();
  const warehouseId = memberships.find(
    (m: any) => m.organization.id === headers["X-Organization"],
  ).organization.warehouses[0].id;
  expect(
    (
      await owner.post("/api/inventory/entries", {
        headers,
        data: {
          warehouseId,
          skuId: sku.id,
          kind: "OPENING",
          quantity: 9,
          unitCost: "1",
          effective: "2020-01-01",
          reason: "Fixture",
          requestId: randomUUID(),
        },
      })
    ).ok(),
  ).toBeTruthy();
  expect(await (await api.get(list, { headers })).json()).toEqual(
    [sku, zero].map((s) => ({
      id: s.id,
      code: s.code,
      unit: s.unit,
      product: { name: s.id === sku.id ? "Mug" : "Book" },
    })),
  );
  expect((await api.get(list, { headers: other })).status()).toBe(403);
  expect((await api.get("/api/catalog/skus", { headers })).status()).toBe(403);
  for (const path of [
    "catalog/skus",
    "inventory/receipts",
    "inventory/issues",
    "inventory/transfers",
  ])
    expect(
      (await api.post("/api/" + path, { headers, data: {} })).status(),
    ).toBe(403);

  const stock = "/api/inventory/stock?skuId=" + sku.id + "&warehouseId=" + warehouseId;
  const original = await (await owner.get(stock, { headers })).json();
  expect(original.onHand).toBe(9);
  expect(await (await api.get(stock, { headers })).json()).toEqual(original);

  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "**" + list,
    async (route) => {
      await pending;
      await route.fulfill({
        status: 500,
        json: { message: "Temporary failure" },
      });
    },
    { times: 1 },
  );
  await page.reload();
  try {
    await expect(page.getByText("Loading inventory…")).toBeVisible();
    await expect(page.getByText("No inventory yet")).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.getByText(/Temporary failure/)).toBeVisible();
  await button("Retry inventory").click();
  await expect(page.locator(".balance strong")).toContainText("9");
  await page.getByRole("combobox", { name: /^SKU/ }).selectOption(zero.id);
  await expect(page.locator(".balance strong")).toContainText("0");
  for (const name of [
    "Catalog",
    "Create SKU",
    "Receive stock",
    "Issue stock",
    "Transfer stock",
  ])
    await expect(button(name)).toHaveCount(0);
  for (const [tab, action] of [
    ["Receipts", "Receive stock"],
    ["Issues", "Issue stock"],
    ["Transfers", "Transfer stock"],
  ]) {
    await button(tab).click();
    await expect(button(action)).toHaveCount(0);
  }
  expect(await (await owner.get(stock, { headers })).json()).toEqual(original);
  await assign("Catalogue reader", ["catalog.view"]);
  expect((await api.get(list, { headers })).status()).toBe(403);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Catalog", exact: true }),
  ).toBeVisible();
  await expect(button("Create SKU")).toHaveCount(0);
  await expect(button("Inventory")).toHaveCount(0);
});
