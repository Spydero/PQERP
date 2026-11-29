import { test, expect } from "@playwright/test";
import { randomUUID, createHmac } from "node:crypto";

test("review earlier orders, correct a mapping and trace the imported draft", async ({
  page,
}, info) => {
  const api = page.request;
  expect(
    (
      await api.post("/api/auth/sign-up/email", {
        data: {
          name: "Intake verifier",
          email: randomUUID() + "@example.test",
          password: randomUUID(),
        },
      })
    ).ok(),
  ).toBeTruthy();
  const org = await (
    await api.post("/api/organizations", {
      data: {
        name: "Fieldstone Demo",
        warehouse: "Main",
        timezone: "UTC",
        currency: "INR",
      },
    })
  ).json();
  const headers = { "X-Organization": org.id };
  const post = async (path: string, data: unknown) => {
    const r = await api.post("/api/" + path, { headers, data });
    expect(r.ok()).toBeTruthy();
    return r.json();
  };
  const customer = await post("sales/customers", { name: "Demo buyer" });
  const sku = await post("catalog/skus", {
    name: "Stoneware mug",
    code: "MUG",
  });
  const [{ organization }] = await (
    await api.get("/api/organizations", { headers })
  ).json();
  const c = await post("sales/intake", {
    name: "Fieldstone storefront",
    kind: "Custom",
    cutover: "2026-11-29T00:00:00Z",
  });
  for (const [kind, external, target] of [
    ["Customer", "buyer", customer.id],
    ["Warehouse", "Main", organization.warehouses[0].id],
  ])
    await post("sales/intake/" + c.id + "/mapping", { kind, external, target });
  for (const [id, date] of [
    ["41", "2026-11-28T23:59:59Z"],
    ["42", "2026-11-29T00:00:00Z"],
  ]) {
    const body = JSON.stringify({
      version: "1",
      orderId: id,
      createdAt: date,
      customer: "buyer",
      currency: "INR",
      state: "open",
      paid: false,
      basis: "Exclusive",
      shipping: "0",
      tax: "0",
      discount: "0",
      total: "350",
      lines: [
        {
          id: "19",
          location: "Main",
          sku: "MUG",
          unit: "each",
          quantity: 2,
          price: "175",
        },
      ],
    });
    expect(
      (
        await api.post("/api/webhooks/v1/orders/" + c.id, {
          data: body,
          headers: {
            "content-type": "application/json",
            "X-PQERP-Signature": createHmac("sha256", c.credential)
              .update(body)
              .digest("base64"),
          },
        })
      ).status(),
    ).toBe(202);
  }
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Sales").click();
  await button("Commerce intake").click();
  await expect(async () => {
    await button("Refresh intake").click();
    await expect(page.getByText(/Before cutover/)).toBeVisible({
      timeout: 500,
    });
  }).toPass();
  await button("Order 41").click();
  await page
    .getByLabel("Reconciliation disposition")
    .fill("Reviewed legacy commitments against the opening list.");
  await button("Record disposition").click();
  await expect(page.getByText(/note ·/)).toBeVisible();
  await page
    .locator("section.panel")
    .last()
    .screenshot({ path: info.outputPath("earlier-review.png") });
  await page.getByText("Source mappings", { exact: true }).click();
  await page.getByLabel("Mapping type").selectOption("SKU");
  await page.getByLabel("External reference").fill("MUG");
  await page.getByLabel("PQERP record").selectOption(sku.id);
  await button("Save mapping").click();
  await expect(page.getByText(/SKU · MUG/)).toBeVisible();
  await page.getByText("Source mappings", { exact: true }).click();
  await button("Order 42").click();
  await expect(page.getByLabel("Reconciliation disposition")).toHaveValue("");
  await button("Replay order").click();
  await expect(async () => {
    await button("Refresh intake").click();
    await expect(button("Open linked Sales order")).toBeVisible({
      timeout: 500,
    });
  }).toPass();
  await page
    .locator("section.panel")
    .last()
    .screenshot({ path: info.outputPath("recovered-draft.png") });
  await button("Open linked Sales order").click();
  await expect(
    page.getByText(/Source Fieldstone storefront · Order 42/),
  ).toBeVisible();
  await expect(page.getByText("MUG · 19")).toBeVisible();
});
