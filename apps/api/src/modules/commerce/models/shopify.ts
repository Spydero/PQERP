import type { CommerceConnection } from "@prisma/client";
import { z } from "zod";
import { Problem } from "../../../domain";
import { source } from "./contract";

export const domain = z.string().regex(/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/);
const install = z.object({
  orgId: z.string(),
  shopId: z.string(),
  secret: z.string().min(16),
  token: z.string().min(1),
});
export function installation(c: Pick<CommerceConnection, "shop" | "orgId">) {
  const credentials = install.safeParse(
    JSON.parse(process.env.PQERP_SHOPIFY_INSTALLATIONS || "{}")[c.shop!],
  );
  if (!credentials.success || credentials.data.orgId !== c.orgId)
    throw new Problem(403, "Shop installation unavailable.");
  return credentials.data;
}

const amount = "{ shopMoney { amount } }";
const fields = `id createdAt edited cancelledAt displayFulfillmentStatus displayFinancialStatus taxesIncluded currencyCode presentmentCurrencyCode
 customer { id } currentTotalPriceSet ${amount} totalShippingPriceSet ${amount}
 currentTotalDiscountsSet ${amount} currentTotalTaxSet ${amount}
 fulfillmentOrders(first: 5) { pageInfo { hasNextPage } nodes { assignedLocation { location { id } } } }
 lineItems(first: 51) { pageInfo { hasNextPage } nodes { id sku quantity currentQuantity originalUnitPriceSet ${amount} } }`;
export const lookup = `query IntakeOrder($id: ID!) { order(id:$id) { ${fields} } }`;
export const scan = `query IntakeRecovery($after:String,$filter:String!) {
 orders(first:1,after:$after,sortKey:UPDATED_AT,query:$filter) { pageInfo { endCursor hasNextPage } nodes { ${fields} } } }`;
type Money = { shopMoney: { amount: string } };
type Node = {
  id: string;
  createdAt: string;
  edited: boolean;
  cancelledAt: string | null;
  displayFulfillmentStatus: string;
  displayFinancialStatus: string;
  taxesIncluded: boolean;
  currencyCode: string;
  presentmentCurrencyCode: string;
  customer: { id: string } | null;
  currentTotalPriceSet: Money;
  totalShippingPriceSet: Money;
  currentTotalDiscountsSet: Money;
  currentTotalTaxSet: Money;
  fulfillmentOrders: {
    pageInfo: { hasNextPage: boolean };
    nodes: { assignedLocation: { location: { id: string } | null } }[];
  };
  lineItems: {
    pageInfo: { hasNextPage: boolean };
    nodes: {
      id: string;
      sku: string | null;
      quantity: number;
      currentQuantity: number;
      originalUnitPriceSet: Money;
    }[];
  };
};
export async function query<T>(
  c: Pick<CommerceConnection, "shop" | "orgId">,
  document: string,
  variables: object,
): Promise<T> {
  let token: string;
  try {
    ({ token } = installation(c));
  } catch {
    throw new Problem(
      503,
      "Shop installation credentials unavailable for processing.",
    );
  }
  const response = await fetch(
    `https://${domain.parse(c.shop)}/admin/api/2026-10/graphql.json`,
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": token,
      },
      body: JSON.stringify({ query: document, variables }),
    },
  );
  if (!response.ok)
    throw new Problem(
      503,
      "Shopify recovery unavailable (" + response.status + ").",
    );
  const body = (await response.json()) as { errors?: unknown; data?: T };
  if (body.errors || !body.data)
    throw new Problem(
      503,
      "Shopify query failed. Check installation scopes and retry.",
    );
  return body.data;
}
export function normalize(n: Node) {
  const locations = new Set(
    n.fulfillmentOrders.nodes.map((f) => f.assignedLocation.location?.id),
  );
  const location =
    locations.size === 1 && !n.fulfillmentOrders.pageInfo.hasNextPage
      ? [...locations][0]
      : "";
  const changed =
    n.presentmentCurrencyCode !== n.currencyCode ||
    n.edited ||
    n.lineItems.pageInfo.hasNextPage ||
    n.lineItems.nodes.some((l) => l.currentQuantity !== l.quantity);
  return source.parse({
    version: "1",
    orderId: n.id.split("/").at(-1),
    createdAt: n.createdAt,
    customer: n.customer?.id ?? "",
    currency: n.currencyCode,
    paid: n.displayFinancialStatus === "PAID",
    basis: n.taxesIncluded ? "Inclusive" : "Exclusive",
    state: n.cancelledAt
      ? "cancelled"
      : n.displayFulfillmentStatus !== "UNFULFILLED"
        ? "fulfilled"
        : changed
          ? "changed"
          : "open",
    shipping: n.totalShippingPriceSet.shopMoney.amount,
    tax: n.currentTotalTaxSet.shopMoney.amount,
    discount: n.currentTotalDiscountsSet.shopMoney.amount,
    total: n.currentTotalPriceSet.shopMoney.amount,
    lines: n.lineItems.nodes.map((l) => ({
      id: l.id,
      sku: l.sku ?? "",
      location: location ?? "",
      unit: "each",
      quantity: l.quantity,
      price: l.originalUnitPriceSet.shopMoney.amount,
    })),
  });
}
export async function fetchOrder(c: CommerceConnection, id: string) {
  const { order } = await query<{ order: Node | null }>(c, lookup, {
    id: "gid://shopify/Order/" + id,
  });
  if (!order || order.id !== "gid://shopify/Order/" + id)
    throw new Problem(409, "Order unavailable in installed shop.");
  return normalize(order);
}
export function fetchPage(c: CommerceConnection, end: Date) {
  // Overlap the completed window to include updates indexed at its boundary.
  const start = c.checkpoint
    ? new Date(+c.checkpoint - 60000).toISOString()
    : null;
  const filter =
    (start ? "updated_at:>='" + start + "' " : "") +
    "updated_at:<='" +
    end.toISOString() +
    "'";
  return query<{
    orders: {
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
      nodes: Node[];
    };
  }>(c, scan, { after: c.cursor, filter });
}

export const shopIdentity =
  "query InstalledShop { shop { id myshopifyDomain } }";
export async function verifyInstallation(
  c: Pick<CommerceConnection, "orgId" | "shop">,
) {
  const registered = installation(c);
  const { shop } = await query<{
    shop: { id: string; myshopifyDomain: string };
  }>(c, shopIdentity, {});
  if (
    shop.id !== "gid://shopify/Shop/" + registered.shopId ||
    shop.myshopifyDomain !== c.shop
  )
    throw new Problem(
      403,
      "Installed shop identity does not match the connection.",
    );
}
