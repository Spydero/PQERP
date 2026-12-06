import { createOperator } from "./staff";
import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";

test("reserve five mugs, ship three, trace the issue and cancel two", async ({
  page, browser, baseURL,
}, info) => {
  const api = page.request;
  expect(
    (
      await api.post("/api/auth/sign-up/email", {
        data: {
          name: "Mira",
          email: randomUUID() + "@example.test",
          password: randomUUID(),
        },
      })
    ).ok(),
  ).toBe(true);
  const org = await (
    await api.post("/api/organizations", {
      data: {
        name: "Northstar Stationery",
        warehouse: "Main",
        timezone: "Asia/Kolkata",
        currency: "INR",
      },
    })
  ).json();
  const headers = { "X-Organization": org.id };
  const memberships = await (
    await api.get("/api/organizations", { headers })
  ).json();
  const warehouseId = memberships[0].organization.warehouses[0].id;
  const sku = await (
    await api.post("/api/catalog/skus", {
      headers,
      data: { name: "Blue mug", code: "MUG-BLUE" },
    })
  ).json();
  expect(
    (
      await api.post("/api/inventory/entries", {
        headers,
        data: {
          warehouseId,
          skuId: sku.id,
          kind: "OPENING",
          unitCost: "125",
          effective: "2020-04-01",
          quantity: 4,
          requestId: randomUUID(),
          reason: "Approved opening count",
        },
      })
    ).ok(),
  ).toBe(true);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await button("Sales").click();
  await button("Add customer").click();
  await page.getByLabel("Customer name").fill("Riverbend Books");
  await button("Save customer").click();
  await button("New sales order").click();
  await page.getByLabel("Order reference").fill("SO-1001");
  await page
    .getByRole("combobox", { name: "SKU", exact: true })
    .selectOption(sku.id);
  await page.getByLabel("Ordered quantity").fill("5");
  await page.getByLabel("Unit price").fill("175");
  await button("Save order draft").click();
  await button("Confirm sales order").click();
  await expect(page.locator(".status")).toHaveText("Confirmed");
  await button("Allocate available stock").click();
  await expect(page.getByText("No stock available at Main for the items awaiting stock.")).toBeVisible();
  expect((await api.post("/api/inventory/entries", {
    headers,
    data: {
      warehouseId, skuId: sku.id, kind: "ADJUSTMENT", quantity: 3,
      effective: "2020-04-02", reason: "Additional test stock", requestId: randomUUID(),
    },
  })).ok()).toBe(true);
  await button("Allocate available stock").click();
  await expect(page.getByText("Reserved at Main: MUG-BLUE × 1.")).toBeVisible();
  await expect(button("Allocate available stock")).toHaveCount(0);
  await button("Ship items").click();
  await page.getByLabel("Shipment reference").fill("SHIP-001");
  await page.getByLabel(/Line 1 · MUG-BLUE/).fill("3");
  await button("Post shipment").click();
  await expect(page.locator(".status")).toHaveText("Partially shipped");
  const shot = (file: string) => page.screenshot({
    path: process.env.PQERP_WALKTHROUGH === "1" ? "screenshots/" + file : info.outputPath(file),
    fullPage: true,
  });
  await shot("36-partial-sales-shipment.png");
  await button("View issue · line 1").click();
  await button("SO-1001 · line 1").click();
  await button("Cancel quantities").click();
  await page
    .getByLabel("Reason for cancellation")
    .fill("Customer reduced order");
  await page.getByLabel(/Line 1 · MUG-BLUE/).fill("1");
  await button("Confirm cancellation").click();
  const firstCancellation = page.getByRole("listitem").filter({hasText:"Reason: Customer reduced order"});
  await expect(firstCancellation).toContainText("Line 1 · MUG-BLUE × 1");
  await expect(page.locator(".status")).toHaveText("Partially shipped");
  await button("Cancel quantities").click();
  await page.getByLabel("Reason for cancellation").fill("Remaining unit declined");
  await page.getByLabel(/Line 1 · MUG-BLUE/).fill("1");
  await button("Confirm cancellation").click();
  await expect(page.locator(".status")).toHaveText("Closed");
  await expect(firstCancellation).toBeVisible();
  await expect(page.getByRole("listitem").filter({hasText:"Remaining unit declined"})).toContainText("Line 1 · MUG-BLUE × 1");
  await button("View issue · line 1").click();
  await button("Authorize return").click();
  await page.getByLabel("Reason for return").fill("Customer returned one mug");
  await button("Confirm authorization").click();
  await page.getByLabel("Condition or dispatch note").fill("Awaiting inspection");
  await button("Post return receipt").click();
  await expect(page.getByText("1 in Returns Hold", {exact:true})).toBeVisible();
  await shot("37-returns-hold.png");
  await page.getByLabel("Condition or dispatch note").fill("Mug inspected and saleable");
  await button("Post disposition").click();
  await expect(page.getByText(/Released from Returns Hold/)).toBeVisible();
  await button("Authorize return").click();
  await page.getByLabel("Reason for return").fill("Second mug arrived damaged");
  await button("Confirm authorization").click();
  await page.getByLabel("Condition or dispatch note").fill("Chipped rim");
  await button("Post return receipt").click();
  await page.getByLabel("Return action").selectOption("DISPOSE");
  await page.getByLabel("Condition or dispatch note").fill("Inspected and unsuitable for sale");
  await button("Post disposition").click();
  await expect(page.getByText(/Written off from Returns Hold/)).toBeVisible();
  await shot("38-customer-return-dispositions.png");
  await button("Inventory").click();
  await expect(page.locator(".balance")).toContainText(
    "Reserved 0 · Available 5",
  );

  // Reuse the remaining shipped unit to exercise approval without stock posting.
  const delegate = await browser.newContext({baseURL});
  try {
    const staff = await createOperator(api, delegate.request, headers);
    const role = await api.post("/api/organizations/access/roles", {headers, data:{
      name:"Returns reviewer", revision:0,
      rights:["inventory.view","returns.view","returns.returnApproval"],
    }});
    expect(role.ok()).toBeTruthy();
    const assignment = "/api/organizations/access/members/" + staff.id;
    expect((await api.put(assignment,{headers,data:{accessRoleId:(await role.json()).id}})).ok()).toBeTruthy();
    const review = await delegate.newPage();
    await review.goto("/");
    const action = (name:string) => review.getByRole("button",{name,exact:true});
    await action("Issues").click();
    await review.getByRole("button",{name:/MUG-BLUE · 3/}).click();
    await action("Authorize return").click();
    await review.getByLabel("Reason for return").fill("Delegated inspection");
    await action("Confirm authorization").click();
    await expect(review.getByLabel("Cancellation reason")).toBeVisible();
    await expect(action("Post return receipt")).toHaveCount(0);
    await review.getByLabel("Cancellation reason").fill("Customer retained the mug");
    await action("Cancel authorization").click();
    await expect(review.getByLabel("Cancellation reason")).toHaveCount(0);
    await action("View stock movements").click();
    await expect(review.locator(".balance strong")).toContainText("5");
    await expect(action("Issue stock")).toHaveCount(0);
    expect((await api.put(assignment,{headers,data:{role:"Operator"}})).ok()).toBeTruthy();
    await review.reload();
    await action("Issues").click();
    await review.getByRole("button",{name:/MUG-BLUE · 3/}).click();
    await expect(review.getByText(/units eligible for return/)).toBeVisible();
    await expect(action("Authorize return")).toHaveCount(0);
  } finally {
    await delegate.close();
  }
});

test("a failed Sales order list identifies the failed panel and retries with existing customers intact", async ({page}, info) => {
  const api = page.request;
  expect((await api.post("/api/auth/sign-up/email", {data:{name:"Sales reviewer",email:randomUUID()+"@example.test",password:randomUUID()}})).ok()).toBeTruthy();
  const org = await (await api.post("/api/organizations",{data:{name:"Sales recovery",warehouse:"Main",currency:"INR",timezone:"UTC"}})).json();
  const headers={"X-Organization":org.id};
  const customer=await (await api.post("/api/sales/customers",{headers,data:{name:"Existing buyer"}})).json();
  const sku=await (await api.post("/api/catalog/skus",{headers,data:{code:"MUG",name:"Mug"}})).json();
  const [{organization}]=await (await api.get("/api/organizations")).json();
  expect((await api.post("/api/sales/orders",{headers,data:{reference:"SO-existing",customerId:customer.id,warehouseId:organization.warehouses[0].id,lines:[{skuId:sku.id,ordered:2,price:"175"}]}})).ok()).toBeTruthy();
  await page.route("**/api/sales/orders", route=>route.fulfill({status:500,json:{message:"Request failed."}}),{times:1});
  await page.goto("/");
  await page.getByRole("button",{name:"Sales",exact:true}).click();
  await expect(page.getByRole("alert").filter({hasText:"Couldn’t load sales orders."})).toContainText("Couldn’t load sales orders.");
  await expect(page.getByText("Existing buyer",{exact:true})).toBeVisible();
  await page.getByRole("alert").filter({hasText:"Couldn’t load sales orders."}).locator("..").screenshot({
    path: process.env.PQERP_WALKTHROUGH === "1" ? "screenshots/77-sales-retry.png" : info.outputPath("77-sales-retry.png"),
  });
  await page.getByRole("button",{name:"Retry sales orders"}).click();
  await expect(page.getByRole("button",{name:"SO-existing"})).toBeVisible();
  await expect(page.getByRole("alert").filter({hasText:"Couldn’t load sales orders."})).toHaveCount(0);
});
