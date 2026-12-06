import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import express, { Router } from "express";
import { z } from "zod";
import type { CommerceConnection } from "@prisma/client";
import { db, scoped, Problem, label } from "../../http";
import { readInstallation, saveReadAccess } from "./woo-installation";
import { comparison } from "./comparison";
import { queueScan } from "./scan";
import { wooOrder } from "./woocommerce";
import { instant, source } from "./contract";
import { accept, connection, event } from "./intake";
import {
  domain,
  installation,
  verifyInstallation,
  fetchPage,
  normalize,
} from "./shopify";

function credential(c: Pick<CommerceConnection, "id" | "nonce">) {
  return createHmac("sha256", process.env.BETTER_AUTH_SECRET!)
    .update("pqerp-commerce-v1:" + c.id + ":" + c.nonce)
    .digest("hex");
}
function verify(body: Buffer, key: string, header?: string) {
  const expected = createHmac("sha256", key).update(body).digest("base64");
  const a = Buffer.from(header ?? ""),
    b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b))
    throw new Problem(401, "Invalid delivery signature.");
}
type Sender = Pick<CommerceConnection, "id" | "orgId" | "kind" | "shop" | "nonce" | "enabled">;

function authenticate(req: express.Request, sender: Sender) {
  const shop = sender.kind === "Shopify" ? installation(sender) : undefined;
  const header = shop ? "X-Shopify-Hmac-Sha256"
    : sender.kind === "WooCommerce" ? "X-WC-Webhook-Signature" : "X-PQERP-Signature";
  verify(req.body, shop?.secret ?? credential(sender), req.get(header));
  if (shop && req.get("X-Shopify-Shop-Domain") !== sender.shop)
    throw new Problem(403, "Installation mismatch.");
  return shop?.shopId;
}

function parseDelivery(req: express.Request, sender: Sender, shopId?: string) {
  let body: unknown;
  try {
    body = JSON.parse(req.body.toString("utf8"));
  } catch {
    throw new Problem(422, "Malformed JSON.");
  }
  if (sender.kind !== "Shopify") {
    const woo = sender.kind === "WooCommerce";
    if (woo && req.get("X-WC-Webhook-Topic") !== "order.created")
      throw new Problem(422, "Select the Order created topic in WooCommerce.");
    return {
      action: "order" as const,
      payload: woo ? wooOrder(body) : source.parse(body),
      detail: woo ? "WooCommerce order.created" : "Contract v1",
    };
  }
  const data = z.record(z.string(), z.unknown()).parse(body);
  const topic = req.get("X-Shopify-Topic");
  if (topic === "app/uninstalled") {
    if (data.myshopify_domain !== sender.shop || String(data.id) !== shopId)
      throw new Problem(403, "Installation mismatch.");
    return { action: "uninstall" as const };
  }
  if (!["orders/create", "orders/updated", "orders/cancelled"].includes(topic ?? ""))
    throw new Problem(422, "Unsupported topic.");
  const gid = z.string().regex(/^gid:\/\/shopify\/Order\/\d+$/).parse(data.admin_graphql_api_id);
  return {
    action: "shopify" as const,
    external: gid.split("/").at(-1)!,
    detail: [topic, req.get("X-Shopify-Event-Id")].filter(Boolean).join(" · "),
    signal: {
      created: z.string().max(80).nullish().parse(data.created_at) ?? undefined,
      cancelled: typeof data.cancelled_at === "string",
    },
  };
}

export const hooks = Router();
hooks.post(
  "/:id",
  express.raw({ type: ["application/json", "application/x-www-form-urlencoded"], limit: "2mb" }),
  async (req, res) => {
    if (!Buffer.isBuffer(req.body))
      throw new Problem(415, "JSON body required.");

    // Unverified deliveries must never queue for the connection's write lock.
    const sender = await db.commerceConnection.findUniqueOrThrow({
      where: { id: label.parse(req.params.id) },
      select: { id: true, orgId: true, kind: true, shop: true, nonce: true, enabled: true },
    });
    if (!sender.enabled) throw new Problem(403, "Connection paused.");
    if (req.is("application/x-www-form-urlencoded")) {
      if (sender.kind !== "WooCommerce" || !/^webhook_id=\d+$/.test(req.body.toString("utf8")))
        throw new Problem(415, "JSON order body required.");
      res.sendStatus(200);
      return;
    }
    const shopId = authenticate(req, sender);
    const delivery = parseDelivery(req, sender, shopId);
    const row = await db.$transaction(async (tx) => {
      // Settings may have changed while this request waited. Only the locked
      // connection can authorise a write, including a Shopify uninstall.
      const c = await connection(tx, sender.id, sender.orgId);
      if (!c.enabled) throw new Problem(403, "Connection paused.");
      if (c.kind !== sender.kind || c.shop !== sender.shop || authenticate(req, c) !== shopId)
        throw new Problem(403, "Installation mismatch.");
      if (delivery.action === "uninstall") {
        await tx.commerceConnection.update({ where: { id: c.id }, data: { enabled: false } });
        return null;
      }
      if (delivery.action === "order")
        return accept(tx, c, delivery.payload.orderId, delivery.payload, "Webhook", delivery.detail);
      const result = await accept(tx, c, delivery.external, null, "Shopify webhook", delivery.detail, delivery.signal);
      if (!result.conflict)
        await tx.commerceOrder.update({
          where: { id: result.id },
          data: { reason: "Fetch Shopify order" },
        });
      return result;
    });
    res.status(202).json({ receipt: row?.id ?? null });
  },
);

export const commerce = Router();
const path = "/intake";
commerce.get(
  path + "/:id/comparison",
  scoped("view", (ctx, r) => comparison(ctx, label.parse(r.params.id))),
);
commerce.post(
  path + "/:id/comparison",
  scoped("members", async ({ tx, orgId, userId }, r) => {
    const scan = await queueScan(tx, orgId, label.parse(r.params.id), true);
    await tx.audit.create({
      data: {
        orgId, actorId: userId, target: scan.connectionId,
        action: "commerce.scan-requested", changes: { scanId: scan.id },
      },
    });
    return { id: scan.id };
  }),
);
commerce.get(
  path + "/:id/read-access",
  scoped("members", async ({ tx, orgId }, req) => {
    const store = await tx.commerceConnection.findFirstOrThrow({
      where: { id: label.parse(req.params.id), orgId, kind: "WooCommerce" },
    });
    const access = readInstallation(store);
    return { settings: access ? { url: access.url, warehouseId: access.comparableWarehouseId ?? null } : null };
  }),
);
commerce.post(
  path + "/:id/read-access",
  scoped("members", async ({ tx, orgId, userId }, req) => {
    const c = await connection(tx, label.parse(req.params.id), orgId);
    await saveReadAccess({tx, orgId, userId}, c, req.body);
    return {configured:true};
  }, 30000),
);
const publicFields = {
  id: true,
  name: true,
  kind: true,
  shop: true,
  enabled: true,
  cutover: true,
  defaultWarehouseId: true,
  checkpoint: true,
  windowEnd: true,
  cursor: true,
} as const;
commerce.get(
  path,
  scoped("view", async ({ tx, orgId }) =>
    (await tx.commerceConnection.findMany({
      where: { orgId },
      select: {
        ...publicFields,
        mappings: true,
        orders: {
          orderBy: { retryAt: "desc" },
          include: { events: { orderBy: { at: "asc" } } },
        },
      },
      orderBy: { name: "asc" },
    })).map(c => ({ ...c, webhookUrl: new URL("/api/webhooks/v1/orders/" + c.id,
      process.env.PQERP_WEBHOOK_ORIGIN || process.env.BETTER_AUTH_URL).href })),
  ),
);
commerce.post(
  path,
  scoped(
    "members",
    async ({ tx, orgId, userId }, r) => {
      const data = z
        .object({
          name: label,
          kind: z.enum(["Custom", "Shopify", "WooCommerce"]),
          shop: domain.optional(),
          cutover: instant.optional(),
          defaultWarehouseId: label.optional(),
        })
        .parse(r.body);
      if (data.kind === "Shopify")
        await verifyInstallation({ orgId, shop: domain.parse(data.shop) });
      if (data.defaultWarehouseId && !await tx.warehouse.count({where:{orgId,id:data.defaultWarehouseId,active:true}}))
        throw new Problem(422, "Choose an active fulfilment warehouse.");
      const c = await tx.commerceConnection.create({
        data: {
          ...data,
          shop: data.kind === "Shopify" ? data.shop : null,
          cutover: data.cutover ? new Date(data.cutover) : new Date(),
          orgId,
          actorId: userId,
        },
      });
      await tx.audit.create({
        data: {
          orgId,
          actorId: userId,
          target: c.id,
          action: "commerce.connected",
        },
      });
      return {
        id: c.id,
        ...(c.kind !== "Shopify" && { credential: credential(c) }),
      };
    },
    15000,
  ),
);
commerce.post(
  path + "/:id/settings",
  scoped(
    "members",
    async ({ tx, orgId, userId }, r) => {
      const c = await connection(tx, label.parse(r.params.id), orgId);
      const action = z.enum(["pause", "resume", "rotate"]).parse(r.body.action);
      if (c.kind === "Shopify") {
        if (action === "rotate")
          throw new Problem(
            422,
            "Rotate Shopify credentials at the installation.",
          );
        if (action === "resume") await verifyInstallation(c);
      }
      const updated = await tx.commerceConnection.update({
        where: { id: c.id },
        data:
          action === "rotate"
            ? { nonce: randomUUID() }
            : { enabled: action === "resume" },
      });
      await tx.audit.create({
        data: {
          orgId,
          actorId: userId,
          target: c.id,
          action: "commerce." + action,
        },
      });
      return action === "rotate"
        ? { credential: credential(updated) }
        : { id: c.id };
    },
    15000,
  ),
);
commerce.post(
  path + "/:id/mapping",
  scoped("draft", async ({ tx, orgId, userId }, r) => {
    const c = await connection(tx, label.parse(r.params.id), orgId);
    const { kind, external, target } = z
      .object({
        kind: z.enum(["Customer", "Warehouse", "SKU"]),
        external: label,
        target: label,
      })
      .parse(r.body);
    const where = { orgId, id: target };
    const exists =
      kind === "Customer"
        ? await tx.customer.count({ where })
        : kind === "Warehouse"
          ? await tx.warehouse.count({ where })
          : await tx.sku.count({ where });
    if (!exists) throw new Problem(404, "Mapping target not found.");
    const key = { connectionId: c.id, kind, external };
    await tx.commerceMapping.upsert({
      where: { connectionId_kind_external: key },
      create: { ...key, target },
      update: { target },
    });
    await tx.audit.create({
      data: {
        orgId,
        actorId: userId,
        target: c.id,
        action: "commerce.mapping",
        changes: { kind, external, target },
      },
    });
    if (c.defaultWarehouseId && c.enabled) {
      const held = await tx.commerceOrder.findMany({where: {
        connectionId: c.id, status: "Review", conflict: false, draftId: null,
        reason: "Missing or ambiguous " + kind + " mapping: " + external,
      }, select: {id:true}});
      for (const row of held) {
        await tx.commerceOrder.update({where:{id:row.id},data:{status:"Pending",reason:"",retryAt:new Date()}});
        await event(tx,row.id,"Mapping resolved",kind + " · " + external);
      }
    }
    return key;
  }),
);
commerce.post(
  path + "/:id/recover",
  scoped(
    "draft",
    async ({ tx, orgId, userId }, r) => {
      const c = await connection(tx, label.parse(r.params.id), orgId);
      if (!c.enabled)
        throw new Problem(409, "Resume connection before recovery.");
      if (c.kind !== "Shopify") {
        const payload = c.kind === "WooCommerce" ? wooOrder(r.body) : source.parse(r.body);
        return {
          receipt: (
            await accept(tx, c, payload.orderId, payload, "Source list", userId)
          ).id,
        };
      }
      const end = c.windowEnd ?? new Date();
      const { orders } = await fetchPage(c, end);
      for (const n of orders.nodes) {
        const s = normalize(n);
        await accept(tx, c, s.orderId, s, "Shopify recovery", userId);
      }
      const { endCursor, hasNextPage } = orders.pageInfo;
      if (hasNextPage && (!endCursor || endCursor === c.cursor))
        throw new Problem(503, "Shopify cursor did not advance.");
      await tx.commerceConnection.update({
        where: { id: c.id },
        data: hasNextPage
          ? { cursor: endCursor, windowEnd: end }
          : { cursor: null, windowEnd: null, checkpoint: end },
      });
      return { more: hasNextPage, count: orders.nodes.length };
    },
    20000,
  ),
);
commerce.post(
  path + "/:id/orders/:order/action",
  scoped("draft", async ({ tx, orgId, userId }, r) => {
    const c = await connection(tx, label.parse(r.params.id), orgId);
    const row = await tx.commerceOrder.findFirstOrThrow({
      where: { id: label.parse(r.params.order), connectionId: c.id },
    });
    const action = z.enum(["replay", "note"]).parse(r.body.action);
    await event(
      tx,
      row.id,
      action,
      userId + (action === "note" ? " · " + label.parse(r.body.note) : ""),
    );
    if (action === "replay" && !row.conflict)
      await tx.commerceOrder.update({
        where: { id: row.id },
        data: {
          status: "Pending",
          retryAt: new Date(),
          reason: c.kind === "Shopify" ? "Fetch Shopify order" : "",
        },
      });
    return { id: row.id };
  }),
);
