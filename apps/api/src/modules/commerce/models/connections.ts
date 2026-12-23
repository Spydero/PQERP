import { type Context, Problem, label } from "../../../domain";
import { createHmac, randomUUID } from "node:crypto";
import { z } from "zod";
import type { CommerceConnection } from "@prisma/client";
import { readInstallation, saveReadAccess } from "./woo-installation";
import { queueScan } from "./scan";
import { wooOrder } from "./woocommerce";
import { instant, source } from "./contract";
import { accept, connection, event } from "./intake";
import { domain, verifyInstallation, fetchPage, normalize } from "./shopify";

export function credential(c: Pick<CommerceConnection, "id" | "nonce">) {
  return createHmac("sha256", process.env.BETTER_AUTH_SECRET!)
    .update("pqerp-commerce-v1:" + c.id + ":" + c.nonce)
    .digest("hex");
}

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

export async function scan({ tx, orgId, userId }: Context, id: string) {
  const scan = await queueScan(tx, orgId, id, true);
  await tx.audit.create({
    data: {
      orgId,
      actorId: userId,
      target: scan.connectionId,
      action: "commerce.scan-requested",
      changes: { scanId: scan.id },
    },
  });
  return { id: scan.id };
}

export async function read({ tx, orgId }: Context, id: string) {
  const store = await tx.commerceConnection.findFirstOrThrow({
    where: { id, orgId, kind: "WooCommerce" },
  });
  const access = readInstallation(store);
  return {
    settings: access
      ? { url: access.url, warehouseId: access.comparableWarehouseId ?? null }
      : null,
  };
}

export async function configure(
  { tx, orgId, userId }: Context,
  id: string,
  body: unknown,
) {
  const c = await connection(tx, id, orgId);
  await saveReadAccess({ tx, orgId, userId }, c, body);
  return { configured: true };
}

export async function list({ tx, orgId }: Context) {
  return (
    await tx.commerceConnection.findMany({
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
    })
  ).map((c) => ({
    ...c,
    webhookUrl: new URL(
      "/api/webhooks/v1/orders/" + c.id,
      process.env.PQERP_WEBHOOK_ORIGIN || process.env.BETTER_AUTH_URL,
    ).href,
  }));
}

export async function create({ tx, orgId, userId }: Context, body: unknown) {
  const data = z
    .object({
      name: label,
      kind: z.enum(["Custom", "Shopify", "WooCommerce"]),
      shop: domain.optional(),
      cutover: instant.optional(),
      defaultWarehouseId: label.optional(),
    })
    .parse(body);
  if (data.kind === "Shopify")
    await verifyInstallation({ orgId, shop: domain.parse(data.shop) });
  if (
    data.defaultWarehouseId &&
    !(await tx.warehouse.count({
      where: { orgId, id: data.defaultWarehouseId, active: true },
    }))
  )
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
}

export async function settings(
  { tx, orgId, userId }: Context,
  id: string,
  body: { action: unknown },
) {
  const c = await connection(tx, id, orgId);
  const action = z.enum(["pause", "resume", "rotate"]).parse(body.action);
  if (c.kind === "Shopify") {
    if (action === "rotate")
      throw new Problem(422, "Rotate Shopify credentials at the installation.");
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
}

export async function mapTarget(
  { tx, orgId, userId }: Context,
  id: string,
  body: unknown,
) {
  const c = await connection(tx, id, orgId);
  const { kind, external, target } = z
    .object({
      kind: z.enum(["Customer", "Warehouse", "SKU"]),
      external: label,
      target: label,
    })
    .parse(body);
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
    const held = await tx.commerceOrder.findMany({
      where: {
        connectionId: c.id,
        status: "Review",
        conflict: false,
        draftId: null,
        reason: "Missing or ambiguous " + kind + " mapping: " + external,
      },
      select: { id: true },
    });
    for (const row of held) {
      await tx.commerceOrder.update({
        where: { id: row.id },
        data: { status: "Pending", reason: "", retryAt: new Date() },
      });
      await event(tx, row.id, "Mapping resolved", kind + " · " + external);
    }
  }
  return key;
}

export async function recover(
  { tx, orgId, userId }: Context,
  id: string,
  body: unknown,
) {
  const c = await connection(tx, id, orgId);
  if (!c.enabled) throw new Problem(409, "Resume connection before recovery.");
  if (c.kind !== "Shopify") {
    const payload =
      c.kind === "WooCommerce" ? wooOrder(body) : source.parse(body);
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
}

export async function orderAction(
  { tx, orgId, userId }: Context,
  id: string,
  order: unknown,
  body: { action: unknown; note?: unknown },
) {
  const c = await connection(tx, id, orgId);
  const row = await tx.commerceOrder.findFirstOrThrow({
    where: { id: label.parse(order), connectionId: c.id },
  });
  const action = z.enum(["replay", "note"]).parse(body.action);
  await event(
    tx,
    row.id,
    action,
    userId + (action === "note" ? " · " + label.parse(body.note) : ""),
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
}
