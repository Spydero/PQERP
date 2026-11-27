import { expect, test } from "@playwright/test";

test("workspace startup recovers from a temporary gateway failure", async ({ page }) => {
  await page.route("**/api/auth/get-session", route => route.fulfill({
    status: 502, contentType: "text/html", body: "<html>Bad Gateway</html>",
  }), { times: 1 });
  await page.goto("/");
  await expect(page.getByRole("main")).toContainText("Service unavailable (502)");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
});

test("a stalled session request times out and can be retried", async ({ page }) => {
  await page.route("**/api/auth/get-session", () => {}, { times: 1 });
  await page.goto("/");
  await expect(page.getByRole("main")).toContainText("The workspace request timed out.", { timeout: 20000 });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
});
