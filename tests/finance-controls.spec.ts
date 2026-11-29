import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { createOperator } from "./staff";

test("owner assigns a bookkeeper, reviews a transfer and matches the evidence", async ({
  page,
  playwright,
}, info) => {
  const owner = page.request;
  const worker = await playwright.request.newContext({
    baseURL: process.env.PQERP_TEST_URL,
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const shot = (file: string) =>
    page.screenshot({
      path:
        process.env.PQERP_FINANCE_WALKTHROUGH === "1"
          ? "screenshots/" + file
          : info.outputPath(file),
      fullPage: true,
    });
  try {
    expect(
      (
        await owner.post("/api/auth/sign-up/email", {
          data: {
            name: "Finance owner",
            email: randomUUID() + "@example.test",
            password: randomUUID(),
          },
        })
      ).ok(),
    ).toBeTruthy();
    const org = await (
      await owner.post("/api/organizations", {
        data: {
          name: "Northstar Controls Verification",
          warehouse: "Main",
          timezone: "Asia/Kolkata",
          currency: "INR",
        },
      })
    ).json();
    const headers = { "X-Organization": org.id };
    await page.goto("/");
    await button("Roles & approvals").click();
    const ownerRow = page.getByRole("group", {name:"Finance owner"});
    await expect(ownerRow.getByText("Owner", {exact:true})).toBeVisible();
    await expect(ownerRow.getByRole("combobox")).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("button",{name:"Members",exact:true})).toHaveAttribute("aria-pressed","true");
    const selectedNav = page.getByRole("navigation").getByRole("button", { name: "Roles & approvals" });
    const inventoryNav = page.getByRole("navigation").getByRole("button", { name: "Inventory" });
    expect(await selectedNav.evaluate(el => el.clientHeight)).toBe(await inventoryNav.evaluate(el => el.clientHeight));
    expect(await selectedNav.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await shot("51-owner-access.png");
    const desktop = page.viewportSize()!;
    await page.setViewportSize({width:390,height:844});
    await ownerRow.getByText("Effective access preview").focus();
    await page.keyboard.press("Enter");
    await expect(ownerRow.getByText(/Organisation ownership/)).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await shot("51a-owner-access-mobile.png");
    await page.setViewportSize(desktop);
    await createOperator(owner, worker, headers);
    await page.reload();
    await button("Roles & approvals").click();
    await button("Roles").click();
    await page.getByLabel("Role name").fill("Bookkeeper");
    for (const checkbox of await page.getByRole("checkbox").all())
      await checkbox.uncheck();
    for (const right of [
      "View billing and cash records",
      "Prepare Finance drafts",
      "Review and reconcile cash evidence",
    ])
      await page.getByLabel(right).check();
    await button("Save role").click();
    await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
    await page
      .getByRole("main")
      .getByRole("button", { name: "Members", exact: true })
      .click();
    const member = page.getByRole("group", { name: "Stock worker" });
    await member
      .getByLabel("Assigned role")
      .selectOption({ label: "Bookkeeper" });
    await member.getByText("Effective access preview").click();
    await member.getByRole("button", { name: "Assign role" }).click();
    await expect(
      member.getByRole("button", { name: "Assign role" }),
    ).toBeDisabled();
    if (
      !(await member
        .getByText("Review and reconcile cash evidence")
        .isVisible())
    )
      await member.getByText("Effective access preview").click();
    await shot("47-bookkeeper-access.png");
    await button("Approval rules").click();
    await page
      .getByLabel("Require approval for transfers", { exact: false })
      .fill("200");
    await button("Save approval rules").click();
    await expect
      .poll(
        async () =>
          (
            await (
              await owner.get("/api/organizations/access", { headers })
            ).json()
          ).policy.transferReviewAmount,
      )
      .toBe("200");
    const draft = await worker.post("/api/finance/documents", {
      headers,
      data: {
        kind: "Transfer",
        account: "Cash",
        amount: "200",
        effective: "2026-11-28",
        reference: "DEPOSIT-200",
        requestId: randomUUID(),
      },
    });
    expect(draft.ok(), await draft.text()).toBeTruthy();
    await button("Cash & Bank").click();
    await button("DEPOSIT-200").click();
    await expect(button("Post transfer")).toBeDisabled();
    await page
      .getByLabel("Review reason", { exact: false })
      .fill("Deposit slip checked against cash register");
    await button("Record decision").click();
    await expect(button("Post transfer")).toBeEnabled();
    await shot("48-transfer-approval.png");
    await button("Post transfer").click();
    const matchEvidence = page.getByText("Match evidence", { exact: true });
    const cashSlip = page.getByLabel("Cash record or deposit slip");
    await matchEvidence.click();
    await expect(cashSlip).toBeVisible();
    await matchEvidence.press("Space");
    await expect(cashSlip).toBeHidden();
    await matchEvidence.press("Enter");
    await expect(cashSlip).toBeVisible();
    await page
      .getByLabel("Bank statement line reference")
      .fill("NOV28-BANK-008");
    await page.getByLabel("Cash record or deposit slip").fill("NOV28-CASH-017");
    await page.getByLabel("Signed amount", { exact: false }).fill("200");
    await button("Confirm evidence match").click();
    await expect(page.getByText("Reconciled", { exact: true })).toBeVisible();
    await shot("49-transfer-reconciliation.png");
  } finally {
    await worker.dispose();
  }
});

test("Owner creates staff with an existing custom role", async ({ page }, info) => {
  const api = page.request;
  expect((await api.post("/api/auth/sign-up/email", {
    data: { name: "Test owner", email: randomUUID() + "@example.test", password: randomUUID() },
  })).ok()).toBeTruthy();
  const org = await (await api.post("/api/organizations", {
    data: { name: "Staff role test", warehouse: "Main", timezone: "Asia/Kolkata", currency: "INR" },
  })).json();
  const headers = { "X-Organization": org.id };
  const role = await (await api.post("/api/organizations/access/roles", {
    headers, data: { name: "Bookkeeper", rights: ["finance.view", "finance.draft"], revision: 0 },
  })).json();
  await page.goto("/");
  await page.getByRole("button", { name: "Members", exact: true }).click();
  await page.getByLabel("Staff name").fill("Demo bookkeeper");
  await page.getByLabel("Staff login").fill(randomUUID());
  await page.getByRole("combobox", { name: "Role", exact: true }).selectOption({ label: "Bookkeeper" });
  await page.screenshot({ path: info.outputPath("bookkeeper-selection.png") });
  await page.getByRole("button", { name: "Create staff account" }).click();
  await expect(page.getByRole("heading", { name: "First sign-in" })).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.locator(".member-row").getByText("Bookkeeper", { exact: true })).toBeVisible();
  const members = await (await api.get("/api/organizations/members", { headers })).json();
  expect(members.find((m: { user: { name: string } }) => m.user.name === "Demo bookkeeper"))
    .toMatchObject({ role: "Operator", accessRoleId: role.id, accessRole: { name: "Bookkeeper" } });
  await page.screenshot({ path: info.outputPath("bookkeeper-assigned.png") });
});
