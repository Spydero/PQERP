// Run from commerce-store with node --env-file=.env checkout.mjs
import { chromium } from "playwright";
import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
process.umask(0o077);
const url = "http://localhost:8187",
  email = randomUUID() + "@example.test",
  password = randomUUID() + "aA!";
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    baseURL: url,
    ...(process.argv.includes("--repeat")
      ? { storageState: ".local/shopper.json" }
      : {}),
    viewport: { width: 1280, height: 960 },
  });
  const p = await context.newPage();
  if (!process.argv.includes("--repeat")) {
    await p.goto("/my-account/");
    await p.locator("#reg_email").fill(email);
    await p.locator("#reg_password").fill(password);
    await p.locator("#reg_password").press("End");
    await p.locator("#reg_password").press("Tab");
    await expect(p.locator(".woocommerce-password-strength")).toContainText(
      "Strong",
      { timeout: 15000 },
    );
    await p.locator('[name="register"]').click();
    await expect(p.locator(".woocommerce-MyAccount-navigation")).toBeVisible({
      timeout: 20000,
    });
    await context.clearCookies();
    await p.goto("/my-account/");
    await p.locator("#username").fill(email);
    await p.locator("#password").fill(password);
    await p.locator('[name="login"]').click();
    await expect(p.locator(".woocommerce-MyAccount-navigation")).toBeVisible();
    await context.storageState({ path: ".local/shopper.json" });
  }
  await p.goto("/product/stoneware-mug/");
  await p.locator('[name="quantity"]').fill("2");
  await p.locator('[name="add-to-cart"]').click();
  await p.goto("/cart/");
  await expect(p.locator(".cart_item")).toContainText("Stoneware mug");
  await p.goto("/checkout/");
  for (const [key, value] of Object.entries({
    first_name: "Robin",
    last_name: "Demo",
    address_1: "1 Fictional Lane",
    city: "Bengaluru",
    postcode: "560001",
    phone: "9000000000",
  })) {
    await p.locator("#billing_" + key).fill(value);
  }
  await p.locator("#billing_country").selectOption("IN", { force: true });
  await p.locator("#billing_state").selectOption("KA", { force: true });
  await p.locator("#place_order").click();
  await expect(p).toHaveURL(/order-received/, { timeout: 45000 });
  const id = p.url().match(/order-received\/(\d+)/)[1];
  await mkdir(".local", { recursive: true });
  await writeFile(".local/last-order", id);
  await p.goto("/my-account/orders/");
  await p
    .locator('a[href*="/view-order/' + id + '/"]')
    .first()
    .click();
  const details = p.locator(".woocommerce-order-details");
  await expect(details).toContainText("Stoneware mug");
  await expect(details).toContainText(/×\s*2/);
  await expect(details).toContainText("350");
  await details.screenshot({ path: ".local/account-order.png" });
  const admin = await browser.newPage({
    baseURL: url,
    viewport: { width: 1440, height: 1000 },
  });
  await admin.goto("/wp-login.php");
  await admin.locator("#user_login").fill("merchant");
  await admin.locator("#user_pass").fill(process.env.STORE_ADMIN_PASSWORD);
  await admin.locator("#wp-submit").click();
  await admin.goto("/wp-admin/admin.php?page=wc-orders&action=edit&id=" + id);
  const lines = admin.locator("#woocommerce-order-items");
  await expect(lines).toContainText("Stoneware mug");
  await expect(lines.locator("tr.item td.quantity").first()).toContainText("2");
  await expect(lines).toContainText("350");
  await lines.screenshot({ path: ".local/admin-order.png" });
  console.log(
    "Customer registration, sign-in, cart, checkout, account and admin verified for order " +
      id +
      " (2 mugs, INR 350).",
  );
} finally {
  await browser.close();
}
