import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { createOperator } from "./staff";

async function workspace(api: APIRequestContext) {
  const signup = await api.post("/api/auth/sign-up/email", {
    data: { name: "Owner", email: randomUUID() + "@example.test", password: randomUUID() },
  });
  expect(signup.ok()).toBeTruthy();
  const org = await api.post("/api/organizations", {
    data: { name: "M9", warehouse: "Main", currency: "INR", timezone: "Asia/Kolkata" },
  });
  expect(org.ok()).toBeTruthy();
  return { "X-Organization": (await org.json()).id };
}

test("JSON errors distinguish syntax, size and field validation", async ({ request }) => {
  for (const [data, status] of [
    ['{"private-marker":', 400],
    [JSON.stringify({ value: "private-marker".repeat(9000) }), 413],
    ["{}", 422],
  ] as const) {
    const response = await request.post("/api/staff/activate", {
      headers: { "Content-Type": "application/json" }, data,
    });
    expect(response.status()).toBe(status);
    expect((await response.json()).message).not.toContain("private-marker");
  }
});

test("Owner sees historical role names after rename, reassignment and removal", async ({ page, request }) => {
  const api = page.request;
  const headers = await workspace(api);
  const user = await createOperator(api, request, headers);
  const root = "/api/organizations";
  const history = root + "/members/history";
  const member = root + "/access/members/" + user.id;
  async function role(name: string, existing?: {id:string; revision:number}) {
    const response = await api.post(root + "/access/roles", {headers, data:{
      id: existing?.id, revision: existing?.revision ?? 0, name,
      rights:["returns.view","returns.returnApproval"],
    }});
    expect(response.ok()).toBeTruthy();
    return response.json();
  }
  const first = await role("Buyer");
  const second = await role("Reviewer");
  async function assign(data: {accessRoleId:string} | {role:string}) {
    expect((await api.put(member,{headers,data})).ok()).toBeTruthy();
  }
  await assign({accessRoleId:first.id});
  await role("Purchaser", first);
  await assign({accessRoleId:second.id});
  await assign({role:"Operator"});
  await assign({accessRoleId:first.id});
  expect((await request.get(history,{headers})).status()).toBe(403);
  expect((await api.delete(root+"/members/"+user.id,{headers,data:{}})).ok()).toBeTruthy();
  const rows = await (await api.get(history,{headers})).json();
  expect(rows).toEqual(expect.arrayContaining([
    expect.objectContaining({previousRole:"Operator",nextRole:"Buyer"}),
    expect.objectContaining({previousRole:"Purchaser",nextRole:"Reviewer"}),
    expect.objectContaining({previousRole:"Reviewer",nextRole:"Operator"}),
    expect.objectContaining({previousRole:"Purchaser",action:"operator.removed"}),
  ]));
  await page.goto("/");
  await page.getByRole("button",{name:"Members",exact:true}).click();
  await page.getByRole("button",{name:"Access history"}).click();
  await page.getByLabel("Filter by name or login").fill("Stock worker");
  await expect(page.getByText("Purchaser → Reviewer")).toBeVisible();
  await expect(page.getByText("Custom access removed")).toBeVisible();
});

test("Finance waits for documents, reports failure and retries before claiming empty", async ({page}) => {
  await workspace(page.request);
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/finance/documents", async route => {
    await pending;
    await route.fulfill({status:500,json:{message:"Temporary failure"}});
  }, {times:1});
  await page.goto("/");
  const open = (name:string) => page.getByRole("button",{name,exact:true}).click();
  try {
    await open("Billing");
    await expect(page.getByText("Loading finance documents…")).toBeVisible();
    await expect(page.getByText("No outstanding balances.")).toHaveCount(0);
    await open("Cash & Bank");
    await expect(page.getByText(/Awaiting reconciliation/)).toHaveCount(0);
  } finally { release(); }
  await expect(page.getByText(/Temporary failure/)).toBeVisible();
  await open("Retry");
  await expect(page.getByText("Awaiting reconciliation (0)")).toBeVisible();
  await open("Billing");
  await expect(page.getByText("No outstanding balances.")).toBeVisible();
});
