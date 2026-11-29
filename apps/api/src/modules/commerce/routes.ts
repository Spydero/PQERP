import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import express, { Router } from "express";
import { z } from "zod";
import type { CommerceConnection } from "@prisma/client";
import { db, scoped, Problem, label } from "../../http";
import { instant, source } from "./contract";
import { accept, connection, event } from "./intake";
import {
  domain,
  installation,
  verifyInstallation,
  fetchPage,
  normalize,
} from "./shopify";

function credential(c: CommerceConnection) {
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
export const hooks = Router();
hooks.post(
  "/:id",
  express.raw({ type: "application/json", limit: "2mb" }),
  async (req, res) => {
    if (!Buffer.isBuffer(req.body))
      throw new Problem(415, "JSON body required.");
    const row = await db.$transaction(async (tx) => {
      const c = await connection(tx, label.parse(req.params.id));
      if (!c.enabled) throw new Problem(403, "Connection paused.");
      const native = c.kind === "Shopify";
      const key = native ? installation(c).secret : credential(c);
      verify(
        req.body,
        key,
        req.get(native ? "X-Shopify-Hmac-Sha256" : "X-PQERP-Signature"),
      );
      if (native && req.get("X-Shopify-Shop-Domain") !== c.shop)
        throw new Problem(403, "Installation mismatch.");
      let data;
      try {
        data = JSON.parse(req.body.toString("utf8"));
      } catch {
        throw new Problem(422, "Malformed JSON.");
      }
      if (!native) {
        const payload = source.parse(data);
        return accept(
          tx,
          c,
          payload.orderId,
          payload,
          "Webhook",
          "Contract v1",
        );
      }
      data = z.record(z.string(), z.unknown()).parse(data);
      const topic = req.get("X-Shopify-Topic");
      if (topic === "app/uninstalled") {
        if (
          data.myshopify_domain !== c.shop ||
          String(data.id) !== installation(c).shopId
        )
          throw new Problem(403, "Installation mismatch.");
        await tx.commerceConnection.update({
          where: { id: c.id },
          data: { enabled: false },
        });
        return null;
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
      const result = await accept(
        tx,
        c,
        gid.split("/").at(-1)!,
        null,
        "Shopify webhook",
        [topic, req.get("X-Shopify-Event-Id")].filter(Boolean).join(" · "),
        {
          created:
            z.string().max(80).nullish().parse(data.created_at) ?? undefined,
          cancelled: typeof data.cancelled_at === "string",
        },
      );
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
const publicFields = {
  id: true,
  name: true,
  kind: true,
  shop: true,
  enabled: true,
  cutover: true,
  checkpoint: true,
  windowEnd: true,
  cursor: true,
} as const;
commerce.get(
  path,
  scoped("view", async ({ tx, orgId }) =>
    tx.commerceConnection.findMany({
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
    }),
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
          kind: z.enum(["Custom", "Shopify"]),
          shop: domain.optional(),
          cutover: instant,
        })
        .parse(r.body);
      if (data.kind === "Shopify")
        await verifyInstallation({ orgId, shop: domain.parse(data.shop) });
      const c = await tx.commerceConnection.create({
        data: {
          ...data,
          shop: data.kind === "Shopify" ? data.shop : null,
          cutover: new Date(data.cutover),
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
        ...(c.kind === "Custom" && { credential: credential(c) }),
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
      if (c.kind === "Custom") {
        const payload = source.parse(r.body);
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
