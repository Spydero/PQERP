import { createHmac, timingSafeEqual } from "node:crypto";
import { db, Problem } from "../../../domain";
import { credential } from "./connections";
import { installation } from "./shopify";
import { source } from "./contract";
import { accept, connection } from "./intake";
import { z } from "zod";
import type { CommerceConnection } from "@prisma/client";
import { wooOrder } from "./woocommerce";

function verify(body: Buffer, key: string, header?: string) {
  const expected = createHmac("sha256", key).update(body).digest("base64");
  const a = Buffer.from(header ?? ""),
    b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b))
    throw new Problem(401, "Invalid delivery signature.");
}
type Sender = Pick<
  CommerceConnection,
  "id" | "orgId" | "kind" | "shop" | "nonce" | "enabled"
>;

function authenticate(input: DeliveryInput, sender: Sender) {
  const shop = sender.kind === "Shopify" ? installation(sender) : undefined;
  const signature = shop
    ? input.shopifySignature
    : sender.kind === "WooCommerce"
      ? input.wooSignature
      : input.customSignature;
  verify(input.body, shop?.secret ?? credential(sender), signature);
  if (shop && input.shopDomain !== sender.shop)
    throw new Problem(403, "Installation mismatch.");
  return shop?.shopId;
}

function parseDelivery(input: DeliveryInput, sender: Sender, shopId?: string) {
  let body: unknown;
  try {
    body = JSON.parse(input.body.toString("utf8"));
  } catch {
    throw new Problem(422, "Malformed JSON.");
  }
  if (sender.kind !== "Shopify") {
    const woo = sender.kind === "WooCommerce";
    if (woo && input.wooTopic !== "order.created")
      throw new Problem(422, "Select the Order created topic in WooCommerce.");
    return {
      action: "order" as const,
      payload: woo ? wooOrder(body) : source.parse(body),
      detail: woo ? "WooCommerce order.created" : "Contract v1",
    };
  }
  const data = z.record(z.string(), z.unknown()).parse(body);
  const topic = input.shopifyTopic;
  if (topic === "app/uninstalled") {
    if (data.myshopify_domain !== sender.shop || String(data.id) !== shopId)
      throw new Problem(403, "Installation mismatch.");
    return { action: "uninstall" as const };
  }
  if (
    !["orders/create", "orders/updated", "orders/cancelled"].includes(
      topic ?? "",
    )
  )
    throw new Problem(422, "Unsupported topic.");
  const gid = z
    .string()
    .regex(/^gid:\/\/shopify\/Order\/\d+$/)
    .parse(data.admin_graphql_api_id);
  return {
    action: "shopify" as const,
    external: gid.split("/").at(-1)!,
    detail: [topic, input.eventId].filter(Boolean).join(" · "),
    signal: {
      created: z.string().max(80).nullish().parse(data.created_at) ?? undefined,
      cancelled: typeof data.cancelled_at === "string",
    },
  };
}

type DeliveryInput = {
  body: Buffer;
  form: boolean;
  shopifySignature?: string;
  wooSignature?: string;
  customSignature?: string;
  shopDomain?: string;
  wooTopic?: string;
  shopifyTopic?: string;
  eventId?: string;
};

function lookupSender(id: string) {
  // Unverified deliveries must never queue for the connection's write lock.
  return db.commerceConnection.findUniqueOrThrow({
    where: { id },
    select: {
      id: true,
      orgId: true,
      kind: true,
      shop: true,
      nonce: true,
      enabled: true,
    },
  });
}

export async function receiveDelivery(id: string, input: DeliveryInput) {
  const sender = await lookupSender(id);
  if (!sender.enabled) throw new Problem(403, "Connection paused.");
  if (input.form) {
    if (
      sender.kind !== "WooCommerce" ||
      !/^webhook_id=\d+$/.test(input.body.toString("utf8"))
    )
      throw new Problem(415, "JSON order body required.");
    return { kind: "ping" } as const;
  }

  const shopId = authenticate(input, sender);
  const delivery = parseDelivery(input, sender, shopId);
  const row = await db.$transaction(async (tx) => {
    // Settings may have changed while this request waited. Only the locked
    // connection can authorise a write, including a Shopify uninstall.
    const c = await connection(tx, sender.id, sender.orgId);
    if (!c.enabled) throw new Problem(403, "Connection paused.");
    if (
      c.kind !== sender.kind ||
      c.shop !== sender.shop ||
      authenticate(input, c) !== shopId
    )
      throw new Problem(403, "Installation mismatch.");
    if (delivery.action === "uninstall") {
      await tx.commerceConnection.update({
        where: { id: c.id },
        data: { enabled: false },
      });
      return null;
    }
    if (delivery.action === "order")
      return accept(
        tx,
        c,
        delivery.payload.orderId,
        delivery.payload,
        "Webhook",
        delivery.detail,
      );
    const result = await accept(
      tx,
      c,
      delivery.external,
      null,
      "Shopify webhook",
      delivery.detail,
      delivery.signal,
    );
    if (!result.conflict)
      await tx.commerceOrder.update({
        where: { id: result.id },
        data: { reason: "Fetch Shopify order" },
      });
    return result;
  });
  return { kind: "accepted", receipt: row?.id ?? null } as const;
}
