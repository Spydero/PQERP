import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

for (const scenario of ["receive","cancel","review"]) test(scenario === "review" ? "review the final four mugs after their same-day physical count" : scenario === "cancel" ? "cancel four outstanding mugs after a partial delivery" : "receive a multi-line order in two deliveries and trace the movement", async ({
  page,
}, info) => {
  const api = page.request;
  const signup = await api.post("/api/auth/sign-up/email", {
    data: {
      name: "Mira",
      email: randomUUID() + "@example.test",
      password: randomUUID(),
    },
  });
  expect(signup.ok()).toBe(true);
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
  for (const [name, code] of [
    ["Blue mug", "MUG-BLUE"],
    ["Kraft notebook", "NOTE-KRAFT"],
    ["Travel Mug 350 ml with insulated stainless steel lid", "MUG-BLUE-350"],
  ]) {
    expect(
      (
        await api.post("/api/catalog/skus", { headers, data: { name, code } })
      ).ok(),
    ).toBe(true);
  }
  await page.setViewportSize({ width: 1280, height: 960 });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const shot = (file: string) =>
    page.screenshot({
      path:
        process.env.PQERP_WALKTHROUGH === "1" && (scenario === "receive" || file.startsWith("34-") || file.startsWith("35-"))
          ? "screenshots/" + file
          : info.outputPath(file),
      fullPage: true,
    });
  await button("Purchasing").click();
  await button("Add supplier").click();
  await page.getByLabel("Supplier name").fill("Riverbend Supply");
  await button("Save supplier").click();
  await expect(page.getByText("Riverbend Supply")).toBeVisible();
  await shot("29-purchasing-supplier.png");
  await button("New purchase order").click();
  await page.getByLabel("Order reference").fill("PO-1042");
  const firstSku = page.getByRole("combobox", {name:"SKU",exact:true}).first();
  await expect(firstSku).toHaveValue("");
  const longName = "MUG-BLUE-350 · Travel Mug 350 ml with insulated stainless steel lid";
  await firstSku.selectOption({label:longName});
  await page.setViewportSize({width:390,height:844});
  const identity = page.locator(".sku-identity");
  await expect(identity).toHaveText(longName);
  expect(await identity.evaluate(el=>el.scrollWidth <= el.clientWidth)).toBe(true);
  await button("Add line").click();
  for (const [i, sku, qty, price] of [
    [0, "MUG-BLUE · Blue mug", "10", "125"],
    [1, "NOTE-KRAFT · Kraft notebook", "5", "45"],
  ] as const) {
    await page
      .getByRole("combobox", { name: "SKU", exact: true })
      .nth(i)
      .selectOption({ label: sku });
    await page.getByLabel("Ordered (each)").nth(i).fill(qty);
    await page.getByLabel("Unit price (INR)").nth(i).fill(price);
  }
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({width,height:960});
    await expect(page.locator(".sku-identity")).toHaveText(["MUG-BLUE · Blue mug","NOTE-KRAFT · Kraft notebook"]);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  await shot("30-purchase-order-entry.png");
  await button("Save order draft").click();
  await button("Confirm order").click();
  await expect(page.locator(".status")).toHaveText("Confirmed");
  const [order] = await (
    await api.get("/api/purchasing/orders", { headers })
  ).json();
  async function balances() {
    return Promise.all(
      order.lines.map(
        async (l: { skuId: string }) =>
          (
            await (
              await api.get("/api/inventory/stock", {
                headers,
                params: { skuId: l.skuId, warehouseId: order.warehouseId },
              })
            ).json()
          ).onHand,
      ),
    );
  }
  expect(await balances()).toEqual([0, 0]);
  await button("Receive items").click();
  await expect(button("Post delivery")).toBeDisabled();
  await page.getByLabel("Receiving now").first().fill("1");
  await expect(button("Post delivery")).toBeEnabled();
  await page.getByLabel("Receiving now").first().fill("0");
  await expect(button("Post delivery")).toBeDisabled();
  await page.getByLabel("Packing-slip reference").fill("RB-201");
  await page.getByLabel("Receiving now").first().fill("6");
  await page.getByLabel("Receiving now").last().fill("5");
  await shot("31-delivery-entry.png");
  const req = page.waitForRequest(
    (r) => r.url().endsWith("/deliveries") && r.method() === "POST",
  );
  await button("Post delivery").click();
  await expect(page.locator(".status")).toHaveText("Partially received");
  expect(await balances()).toEqual([6, 5]);
  const request = await req;
  const result = await (await request.response())!.json();
  const retry = await api.post(request.url(), {
    headers,
    data: request.postDataJSON(),
  });
  expect(await retry.json()).toEqual(result);
  await shot("32-partially-received.png");
  if (scenario !== "receive") {
    // Another worker completes a count after the receiver has filled in the slip.
    const datesLoaded = page.waitForResponse(r=>r.url().endsWith("/receipt-dates"));
    await button("Receive items").click();
    await datesLoaded;
    await page.getByLabel("Packing-slip reference").fill("RB-LATE");
    await page.getByLabel("Receiving now").fill("4");
    const effective = await page.getByLabel("Received date").inputValue();
    const selection = {effective,warehouseId:order.warehouseId,skuId:order.lines[0].skuId};
    const preview = await (await api.get("/api/inventory/entries/preview",{headers,params:selection})).json();
    expect((await api.post("/api/inventory/entries",{headers,data:{...selection,kind:"COUNT",quantity:6,version:preview.version,requestId:randomUUID(),reason:"End of day count"}})).ok()).toBe(true);
    const rejected = page.waitForResponse(r=>r.url().endsWith("/deliveries") && r.status()===409);
    await button("Post delivery").click();
    await rejected;
    await expect(page.getByRole("status")).toContainText("MUG-BLUE at Main");
    await expect(page.getByRole("status")).toContainText("Ordinary posting is closed today");
    await expect(button("Post delivery")).toBeDisabled();
    await expect(page.getByLabel("Packing-slip reference")).toHaveValue("RB-LATE");
    await expect(page.getByLabel("Receiving now")).toHaveValue("4");
    expect(await balances()).toEqual([6,5]);
    if (scenario === "review") {
      await page.getByLabel("Arrival time").fill("00:01");
      await page.getByLabel("How was the arrival verified?").fill("Dock log and signed slip confirm arrival after counting.");
      const qty = page.getByLabel("Receiving now");
      await qty.fill("6");
      await button("Submit arrival for review").click();
      expect(await qty.evaluate(input => (input as HTMLInputElement).validity.rangeOverflow)).toBe(true);
      const orderPath = "/api/purchasing/orders/" + order.id;
      const before = await (await api.get(orderPath, {headers})).json();
      expect(before.lines[0].outstanding).toBe(4);
      const excess = await api.post(orderPath + "/arrival-reviews", {headers, data:{
        requestId:randomUUID(), received:effective, reference:"RB-LATE", arrivalTime:"00:01",
        evidence:"Signed slip", lines:[{lineId:order.lines[0].id, quantity:6, cost:"125"}]
      }});
      expect(excess.status()).toBe(409);
      expect(await excess.text()).toContain("4 outstanding");
      expect(await (await api.get(orderPath, {headers})).json()).toEqual(before);
      expect(await balances()).toEqual([6,5]);
      await qty.fill("4");
      await button("Submit arrival for review").click();
      await expect(page.getByText("Post-count arrival · RB-LATE")).toBeVisible();
      expect(await balances()).toEqual([6,5]);
      await page.getByRole("combobox",{name:"Decision",exact:true}).selectOption("approved");
      await page.getByRole("checkbox",{name:/I verified/}).check();
      await page.getByLabel("Reason for decision").fill("Checked the slip against the count sheet.");
      await shot("35-post-count-review.png");
      await button("Record decision").click();
      await expect(page.locator(".status")).toHaveText("Closed");
      expect(await balances()).toEqual([10,5]);
      return;
    }
    await button("Cancel").click();
    await button("Receive items").click();
    await expect(page.getByRole("status")).toContainText(effective);
    await button("Cancel").click();
    await button("Cancel outstanding").click();
    await page.getByLabel("Reason for cancelling all outstanding units").fill("Supplier discontinued the remaining mugs");
    await button("Confirm cancellation").click();
    await expect(page.locator(".status")).toHaveText("Closed");
    await expect(page.locator("tbody tr").first().locator("td")).toHaveText(["1","MUG-BLUE","125","10","6","4","0"]);
    expect(await balances()).toEqual([6,5]);
    await shot("34-cancelled-purchase-remainder.png");
    return;
  }
  await button("Receive items").click();
  await page.getByLabel("Packing-slip reference").fill("RB-208");
  await page.getByLabel("Receiving now").fill("4");
  await button("Post delivery").click();
  await expect(page.locator(".status")).toHaveText("Closed");
  expect(await balances()).toEqual([10, 5]);
  await shot("33-closed-purchase-order.png");
  await button("View receipt").last().click();
  await button("Authorize return").click();
  await page.getByLabel("Reason for return").fill("Supplier accepted one surplus mug");
  await button("Confirm authorization").click();
  await page.getByLabel("Condition or dispatch note").fill("Packed and handed to supplier");
  await button("Post supplier dispatch").click();
  await expect(page.getByText(/Supplier return dispatched/)).toBeVisible();
  expect(await balances()).toEqual([9, 5]);
  await shot("39-supplier-return.png");
  await button("View stock movements").click();
  await button("RB-208").click();
  await button("View delivery RB-208 · Order line 1").click();
  await expect(page.locator("tr.purchase-focus")).toContainText("MUG-BLUE");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
