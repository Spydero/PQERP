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
  await expect(page.getByRole("row").filter({hasText:"Customer"})).toContainText("Demo buyer");
  await expect(page.getByLabel("Mapping type")).toHaveCount(0);
  await button("Add mapping").click();
  await page.getByLabel("Mapping type").selectOption("SKU");
  await page.getByLabel("Store reference").fill("UNKNOWN");
  await expect(page.getByLabel("PQERP record")).toHaveValue("");
  await expect(button("Save mapping")).toBeDisabled();
  await page.getByLabel("Store reference").fill("MUG");
  await expect(page.getByLabel("PQERP record")).toHaveValue(sku.id);
  await page.getByLabel("PQERP record").selectOption(sku.id);
  await button("Save mapping").click();
  await expect(page.getByRole("row").filter({hasText:"SKU"}).filter({hasText:"MUG"})).toBeVisible();
  await page.getByText("Source mappings", { exact: true }).click();
  await expect(page.getByRole("columnheader", {name:"Import status"})).toBeVisible();
  await button("Order 42").click();
  await expect(page.getByLabel("Reconciliation disposition")).toHaveValue("");
  await button("Replay order").click();
  await expect(button("Open linked Sales order")).toBeVisible({timeout:10000});
  await page
    .locator("section.panel")
    .last()
    .screenshot({ path: info.outputPath("recovered-draft.png") });
  await button("Open linked Sales order").click();
  const title = page.getByRole("heading", {name: "Sales order #42", exact: true});
  await expect(title).toBeVisible();
  await expect(page.getByText("Fieldstone storefront · Imported")).toBeVisible();
  await page.setViewportSize({width:390, height:844});
  const bounds = await title.boundingBox();
  expect(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390).toBeTruthy();
  await page.getByText("PQERP order reference", {exact:true}).click();
  await expect(page.locator("details[open] p").filter({hasText:"Commerce "})).toBeVisible();
  await expect(page.getByText("MUG · 19")).toBeVisible();
});

test("owner creates a native WooCommerce connection and gets its delivery URL", async ({page}, info) => {
  const api = page.request;
  expect((await api.post("/api/auth/sign-up/email", {data: {
    name: "Setup tester", email: randomUUID()+"@example.test", password: randomUUID(),
  }})).ok()).toBeTruthy();
  expect((await api.post("/api/organizations", {data: {
    name: "Setup fixture", warehouse: "Main", timezone: "UTC", currency: "INR",
  }})).ok()).toBeTruthy();
  await page.goto("/");
  await page.getByRole("button", {name:"Sales",exact:true}).click();
  await page.getByRole("button", {name:"Commerce intake"}).click();
  await page.getByText("Connect a store", {exact:true}).click();
  await page.getByLabel("Connection name").fill("My Woo shop");
  await expect(page.getByRole("combobox", {name:"Store platform",exact:true})).toHaveValue("WooCommerce");
  await expect(page.getByLabel("Import orders starting")).toHaveValue("now");
  await page.getByRole("button", {name:"Create connection"}).click();
  await expect(page.getByLabel("PQERP receiving URL")).toHaveValue(/^https?:\/\/.+\/api\/webhooks\/v1\/orders\/[a-f0-9-]{36}$/);
  await expect(page.getByText("Copy the signing credential now", {exact:false})).toBeVisible();
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", {
    configurable: true, value: {
      text: "",
      async writeText(value: string) { this.text = value; },
      async readText() { return this.text; },
    },
  }));
  const credentialRow = page.getByRole("button", {name:"Hide credential"}).locator("..");
  await credentialRow.getByRole("button", {name:"Copy credential"}).click();
  await expect(credentialRow.getByRole("button", {name:"Copied", exact:true})).toBeVisible();
  expect(await credentialRow.locator("code").evaluate(async el => el.textContent === await navigator.clipboard.readText())).toBe(true);
  const urlRow = page.getByLabel("PQERP receiving URL").locator("../..");
  await urlRow.getByRole("button", {name:"Copy URL"}).click();
  await expect(urlRow.getByRole("button", {name:"Copied", exact:true})).toBeVisible();
  expect(await page.getByLabel("PQERP receiving URL").evaluate(async (el: HTMLInputElement) => el.value === await navigator.clipboard.readText())).toBe(true);
  await expect(urlRow.getByRole("button", {name:"Copy URL"})).toBeVisible();
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", {configurable:true, value:undefined}));
  await urlRow.getByRole("button", {name:"Copy URL"}).click();
  await expect(urlRow.getByRole("status")).toContainText("copy it manually");
  await page.getByRole("button",{name:"Hide credential"}).click();
  await expect(page.getByText(/Paste the URL into Delivery URL/)).toBeVisible();
  await page.locator("section.panel").last().screenshot({path: info.outputPath("woo-direct-setup.png"),
    maskColor:"#d7e3e2", mask:[page.getByLabel("PQERP receiving URL")]});
  await page.setViewportSize({width:390,height:844});
  await page.getByText("Connection settings", {exact:true}).click();
  await page.getByLabel("HTTPS store URL").fill("https://127.0.0.1");
  await page.getByLabel("Consumer key", {exact:true}).fill("ck_" + "a".repeat(40));
  await page.getByLabel("Consumer secret", {exact:true}).fill("cs_" + "a".repeat(40));
  await page.getByRole("button", {name:"Test and save read access"}).click();
  await expect(page.getByText("Use a publicly reachable HTTPS store address.", {exact:true})).toBeVisible();
  await page.getByText("Source mappings", {exact:true}).click();
  const panel = page.locator("section.panel").last();
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy();
  const pause = await page.getByRole("button", {name:"Pause intake"}).boundingBox();
  const rotate = await page.getByRole("button", {name:"Rotate signing credential"}).boundingBox();
  expect(pause && rotate && (rotate.y >= pause.y + pause.height + 4 || rotate.x >= pause.x + pause.width + 4)).toBeTruthy();
  await page.getByText("Recover missed orders", {exact:true}).click();
  await page.getByText("Compare WooCommerce orders", {exact:true}).click();
  await expect(page.getByText("Last successful scan · None yet")).toBeVisible();
  await expect(page.getByText(/Optional store scans require/)).toBeVisible();
  const recovery = page.getByLabel("WooCommerce order (REST API v3 JSON)");
  await recovery.fill('{"id":42}');
  const original = await page.getByLabel("Source connection").inputValue();
  const [{organization}] = await (await api.get("/api/organizations")).json();
  const second = await api.post("/api/sales/intake", {
    headers: {"X-Organization": organization.id},
    data: {name:"Second Woo shop", kind:"WooCommerce", defaultWarehouseId:organization.warehouses[0].id},
  });
  expect(second.ok()).toBeTruthy();
  const secondId = (await second.json()).id;
  await page.route("**/intake/" + secondId + "/read-access", route => route.fulfill({
    json: {settings:{url:"https://shop.example.test",warehouseId:null}},
  }));
  await page.getByRole("button", {name:"Refresh intake"}).click();
  await page.getByLabel("Source connection").selectOption(secondId);
  await expect(recovery).toHaveValue("");
  await expect(page.getByText("Read access verified", {exact:true})).toBeVisible();
  await expect(page.getByLabel("Consumer secret", {exact:true})).toHaveCount(0);
  await page.getByRole("button", {name:"Replace credentials"}).click();
  await expect(page.getByLabel("HTTPS store URL")).toHaveValue("https://shop.example.test");
  await expect(page.getByLabel("Consumer secret", {exact:true})).toHaveValue("");
  await page.getByRole("button",{name:"Cancel",exact:true}).click();
  await expect(page.getByRole("button",{name:"Replace credentials"})).toBeVisible();
  await page.getByLabel("Source connection").selectOption(original);
  await expect(recovery).toHaveValue("");
  await page.getByRole("button", {name:"Pause intake"}).click();
  await expect(page.getByRole("button", {name:"Recover order"})).toBeDisabled();
});

test("commerce reports trace an imported draft and distinguish store and ERP payment",async({page},info)=>{
  const api=page.request;
  await api.post("/api/auth/sign-up/email",{data:{name:"Commerce reader",email:randomUUID()+"@example.test",password:randomUUID()}});
  await api.post("/api/organizations",{data:{name:"Commerce reports",warehouse:"Main",timezone:"UTC",currency:"INR"}});
  const [{organization}]=await (await api.get("/api/organizations")).json();
  const headers={"X-Organization":organization.id};
  const post=async(path:string,data:unknown)=>{
    const res=await api.post("/api/"+path,{headers,data});
    expect(res.ok(),await res.text()).toBeTruthy();
    return res.json();
  };
  await post("catalog/skus",{name:"Notebook",code:"NOTE"});
  const c=await post("sales/intake",{name:"Notebook store",kind:"WooCommerce",cutover:"2020-01-01T00:00:00Z",defaultWarehouseId:organization.warehouses[0].id});
  await post("sales/intake/"+c.id+"/recover",{id:40,customer_id:1,status:"processing",billing:{first_name:"Buyer"},currency:"INR",
    date_created_gmt:"2020-01-02T00:00:00",date_paid_gmt:"2020-01-02T00:01:00",shipping_total:"0",discount_total:"0",total_tax:"0",total:"450",
    line_items:[{id:71,sku:"NOTE",quantity:5,subtotal:"450"}]});
  await expect.poll(async()=> (await (await api.get("/api/sales/reports/commerce-demand",{headers})).json()).rows.length).toBe(1);
  await page.goto("/");
  await page.getByRole("button",{name:"Reports",exact:true}).click();
  const report=page.getByRole("combobox",{name:"Report",exact:true});
  await report.selectOption("commerce-demand");
  await expect(page.getByRole("row").filter({hasText:"Notebook store"})).toContainText("NOTE");
  await page.getByLabel("Store",{exact:true}).fill("other");
  await expect(page.getByText("No matching rows.",{exact:true})).toBeVisible();
  await report.selectOption("commerce-stock");
  await expect(page.getByText(/Awaiting the first completed WooCommerce scan/)).toBeVisible();
  await page.getByRole("button",{name:"Finance",exact:true}).click();
  await report.selectOption("commerce-amounts");
  await expect(page.getByRole("row").filter({hasText:"Notebook store"})).toContainText("Paid");
  await expect(page.getByRole("button",{name:/INR collected 0.00/i})).toBeVisible();
  await page.locator(".report-detail").screenshot({path:info.outputPath("commerce-payment-report.png")});
});
