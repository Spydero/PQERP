import { createOperator } from "./staff";
import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";

async function register(request: APIRequestContext, name: string) {
  const result = await request.post("/api/auth/sign-up/email", {
    data: { name, email: randomUUID() + "@example.test", password: randomUUID() },
  });
  expect(result.ok()).toBeTruthy();
  return (await result.json()).user as {id:string; email:string};
}

test("owner delegates warehouse access and can revoke it from a live Admin session", async ({ page, browser, baseURL }) => {
  const {id:owner} = await register(page.request, "Owner");
  const setup = { warehouse: "Main", currency: "INR", timezone: "Asia/Kolkata" };
  async function organization(name: string) {
    const result = await page.request.post("/api/organizations", { data: { ...setup, name } });
    expect(result.ok()).toBeTruthy();
    return (await result.json()).id as string;
  }
  const org = await organization("Admin verification");
  const other = await organization("Other organization");
  const headers = { "X-Organization": org };
  const historyPath = "/api/organizations/members/history";
  const context = await browser.newContext({ baseURL });
  try {
    const login = randomUUID();
    await page.goto("/");
    await page.getByLabel("Organization", {exact:true}).selectOption(org);
    await page.getByRole("button", {name:"Members",exact:true}).click();
    await page.getByLabel("Staff name").fill("Delegate");
    await page.getByLabel("Staff login").fill(login);
    await page.getByRole("combobox", {name:"Role",exact:true}).selectOption("Admin");
    await page.getByRole("button", {name:"Create staff account"}).click();
    const code = await page.getByRole("status").locator("code").innerText();
    const admin = await context.newPage();
    await admin.goto("/");
    await admin.getByRole("button",{name:"Set up staff password"}).click();
    await admin.getByLabel("Staff login").fill(login);
    await admin.getByLabel("One-time setup code").fill(code);
    await admin.getByLabel("New password").fill(randomUUID());
    await admin.getByRole("button",{name:"Set password and sign in"}).click();
    await expect(admin.getByRole("heading",{name:"Inventory",exact:true})).toBeVisible();
    await admin.getByRole("button", {name:"Members",exact:true}).click();
    await expect(admin.getByRole("button",{name:"Access history"})).toHaveCount(0);
    expect((await context.request.get(historyPath,{headers})).status()).toBe(403);
    const user = (await (await context.request.get("/api/auth/get-session")).json()).user.id;
    const worker = await browser.newContext({baseURL});
    try {
      const operator = await createOperator(context.request,worker.request,headers);
      expect((await worker.request.get(historyPath,{headers})).status()).toBe(403);
      const workerPage = await worker.newPage();
      await workerPage.goto("/");
      await expect(workerPage.getByRole("heading",{name:"Inventory",exact:true})).toBeVisible();
      await expect(workerPage.getByRole("button",{name:"Members",exact:true})).toHaveCount(0);
      const path = "/api/organizations/members/"+operator.id;
      expect((await context.request.post("/api/organizations/members",{headers,data:{staffCode:randomUUID(),name:"Denied",role:"Admin"}})).status()).toBe(403);
      await page.request.patch(path,{headers,data:{role:"Admin"}});
      expect((await context.request.delete(path,{headers,data:{}})).status()).toBe(403);
      await page.request.patch(path,{headers,data:{role:"Operator"}});
      expect((await context.request.delete(path,{headers,data:{}})).ok()).toBeTruthy();
      expect((await worker.request.get("/api/catalog/skus",{headers})).status()).toBe(401);
    } finally { await worker.close(); }
    await admin.getByRole("button", { name: "Warehouses", exact: true }).click();
    await admin.getByLabel("Warehouse name").fill("Showroom");
    await admin.getByRole("button", { name: "Add warehouse" }).click();
    await admin.getByRole("button", { name: "Manage warehouse Showroom" }).click();
    const dialog = admin.getByRole("dialog");
    await dialog.getByLabel("Warehouse name").fill("Gallery");
    await dialog.getByRole("button", { name: "Save name" }).click();
    await admin.getByRole("button", { name: "Manage warehouse Gallery" }).click();
    await expect(dialog.getByText("Showroom → Gallery")).toBeVisible();
    expect((await context.request.patch("/api/organizations/members/" + owner, {
      headers, data: { role: "Operator" },
    })).status()).toBe(403);
    expect((await context.request.post("/api/organizations/warehouses", {
      headers: { "X-Organization": other }, data: { name: "Denied" },
    })).status()).toBe(403);
    expect((await page.request.patch("/api/organizations/members/" + user, {
      headers, data: { role: "Owner" },
    })).status()).toBe(422);
    expect((await page.request.delete("/api/organizations/members/" + owner, {
      headers, data: {},
    })).status()).toBe(404);

    await page.getByRole("button", { name: "Change to Operator" }).click();
    await expect(page.getByRole("button", { name: "Change to Admin" })).toBeVisible();
    await dialog.getByLabel("Warehouse name").fill("Denied");
    await dialog.getByRole("button", { name: "Save name" }).click();
    await expect(dialog.getByRole("alert")).toHaveText(/Access denied/);
    expect((await context.request.get("/api/catalog/skus", { headers })).status()).toBe(200);

    await page.getByRole("button", { name: "Change to Admin" }).click();
    await expect(page.getByRole("button", { name: "Change to Operator" })).toBeVisible();
    const reset = await page.request.post("/api/organizations/members/"+user+"/setup",{headers,data:{}});
    expect(reset.ok()).toBeTruthy();
    await page.getByRole("button", { name: "Remove access" }).click();
    await expect(page.getByRole("button", { name: "Remove access" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "First sign-in" })).toHaveCount(0);
    expect((await context.request.get("/api/catalog/skus", { headers })).status()).toBe(401);
    await page.getByRole("button", {name:"Access history"}).click();
    await expect(page.getByRole("row").filter({hasText:"Operator access removed"})).toContainText("Delegate");
    await page.getByLabel("Filter by name or login").fill(login);
    const staffRows = page.locator("tbody tr").filter({has:page.getByRole("cell",{name:new RegExp("Delegate.*"+login)})});
    await expect(staffRows.filter({hasText:"Admin access removed"})).toContainText("Owner");
    await expect(staffRows.filter({hasText:"Staff account created"}).filter({hasText:"Admin"}).first()).toBeVisible();
    await expect(staffRows.filter({hasText:"First password set"}).first()).toBeVisible();
    await expect(staffRows.filter({hasText:"Staff password reset"})).toBeVisible();
    await expect(staffRows.filter({hasText:"Admin → Operator"}).first()).toBeVisible();
    const history = await (await page.request.get(historyPath,{headers})).json();
    expect(history.some((e:{action:string}) => e.action.startsWith("warehouse."))).toBe(false);
    expect(JSON.stringify(history)).not.toContain(code);
    expect(JSON.stringify(history)).not.toContain((await reset.json()).code);
    await page.getByRole("button",{name:"Back",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Members",exact:true})).toBeVisible();
    expect(await (await page.request.get(historyPath,{headers:{"X-Organization":other}})).json()).toEqual([]);
  } finally {
    await context.close();
  }
});

test("staff can retry sign-in after password setup succeeds and sign-in is interrupted", async ({page, browser, baseURL}) => {
  await register(page.request, "Owner");
  const org = await page.request.post("/api/organizations", {data:{name:"Setup recovery", warehouse:"Main", currency:"INR", timezone:"Asia/Kolkata"}});
  expect(org.ok()).toBeTruthy();
  const login = randomUUID();
  const provision = await page.request.post("/api/organizations/members", {
    headers:{"X-Organization":(await org.json()).id}, data:{name:"Delegate", staffCode:login}
  });
  expect(provision.ok()).toBeTruthy();
  const context = await browser.newContext({baseURL});
  try {
    const staff = await context.newPage();
    await staff.route("**/api/auth/sign-in/email", route => route.fulfill({
      status:503, json:{message:"Sign-in temporarily unavailable."}
    }), {times:1});
    await staff.goto("/");
    await staff.getByRole("button",{name:"Set up staff password"}).click();
    const password = randomUUID();
    await staff.getByLabel("Staff login").fill(login);
    await staff.getByLabel("One-time setup code").fill((await provision.json()).code);
    await staff.getByLabel("New password").fill(password);
    await staff.getByRole("button",{name:"Set password and sign in"}).click();
    await expect(staff.getByRole("main").getByRole("alert")).toContainText("temporarily unavailable");
    await expect(staff.getByRole("heading",{name:"Sign in",exact:true})).toBeVisible();
    await expect(staff.getByLabel("Email or staff login")).toHaveValue(login);
    await staff.getByLabel("Password",{exact:true}).fill(password);
    await staff.getByRole("button",{name:"Sign in",exact:true}).click();
    await expect(staff.getByRole("heading",{name:"Inventory",exact:true})).toBeVisible();
  } finally { await context.close(); }
});
