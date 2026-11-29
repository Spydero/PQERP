export function simulateShop(shop: string) {
  const T = "2026-11-29T00:00:00Z";
  const money = (amount: string) => ({ shopMoney: { amount } });
  const node = (id: string, createdAt: string) => ({
    id: "gid://shopify/Order/" + id,
    createdAt,
    edited: false,
    cancelledAt: null as string | null,
    displayFulfillmentStatus: "UNFULFILLED",
    displayFinancialStatus: "PAID",
    taxesIncluded: false,
    currencyCode: "INR",
    presentmentCurrencyCode: "INR",
    customer: { id: "buyer" },
    currentTotalPriceSet: money("875"),
    totalShippingPriceSet: money("0"),
    currentTotalDiscountsSet: money("0"),
    currentTotalTaxSet: money("0"),
    fulfillmentOrders: {
      pageInfo: { hasNextPage: false },
      nodes: [{ assignedLocation: { location: { id: "Main" } } }],
    },
    lineItems: {
      pageInfo: { hasNextPage: false },
      nodes: [
        {
          id: "line",
          sku: "MUG",
          quantity: 5,
          currentQuantity: 5,
          originalUnitPriceSet: money("175"),
        },
      ],
    },
  });
  const nodes = [
    node("41", "2026-11-28T23:59:59.999Z"),
    node("42", T),
    node("43", "2026-11-29T00:00:00.001Z"),
  ];
  const realFetch = global.fetch;
  const fault = { failPage: false };
  global.fetch = async (input, init) => {
    if (String(input) !== "https://" + shop + "/admin/api/2026-10/graphql.json")
      return realFetch(input, init);
    const { query, variables } = JSON.parse(String(init?.body));
    if (query.includes("InstalledShop"))
      return Response.json({
        data: { shop: { id: "gid://shopify/Shop/19", myshopifyDomain: shop } },
      });
    if (query.includes("IntakeOrder"))
      return Response.json({
        data: { order: nodes.find((n) => n.id === variables.id) },
      });
    if (fault.failPage)
      return Response.json({ errors: [{ message: "temporary error" }] });
    const i = Number(variables.after ?? 0);
    return Response.json({
      data: {
        orders: {
          nodes: [nodes[i]],
          pageInfo: { endCursor: String(i + 1), hasNextPage: i < 2 },
        },
      },
    });
  };
  return {
    nodes,
    fault,
    restore: () => {
      global.fetch = realFetch;
    },
  };
}
