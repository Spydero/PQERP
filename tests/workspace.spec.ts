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

test("sign out, sign in and register another owner in the same tab", async ({ page }) => {
  const first = crypto.randomUUID() + "@example.test";
  const second = crypto.randomUUID() + "@example.test";
  const password = crypto.randomUUID();
  const signup = async (email: string) => {
    await page.getByRole("button", { name: "Create an account" }).click();
    await page.getByLabel("Name", { exact: true }).fill("Session test owner");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(page.getByRole("button", { name: "Create an organization" })).toBeVisible();
  };
  await page.goto("/");
  await signup(first);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByLabel("Email or staff login").fill(first);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Create an organization" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await signup(second);
  const session = await page.request.get("/api/auth/get-session");
  expect((await session.json()).user.email).toBe(second);
});
