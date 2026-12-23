import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { label, Problem, type Context } from "../../../domain";
import { lockStock, requireActive } from "../../inventory/models/stock";
import * as orders from "../../purchasing/models/orders";
import { planningRows } from "./planning";
import { worksheetQuantity } from "./position";

const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const pair = (warehouse: string, sku: string) =>
  JSON.stringify([warehouse, sku]);
const count = z.number().int().min(0).max(2147483647);
const preference = z.strictObject({
  warehouseId: label,
  skuId: label,
  supplierId: label.nullable(),
  previous: label.nullable(),
});
const limits = z.strictObject({ minimum: count, multiple: count.positive() });
const constraint = limits.extend({
  skuId: label,
  supplierId: label,
  previous: limits,
});

export async function settings(ctx: Context, body: unknown) {
  const { tx, orgId, userId: actorId } = ctx;
  await orders.lockDraftCreation(ctx);
  const data = z.union([preference, constraint]).parse(body);
  const { skuId, supplierId } = data;
  const sku = await tx.sku.findUnique({
    where: { orgId_id: { orgId, id: skuId } },
    select: { id: true },
  });
  if (!sku) throw new Problem(404, "SKU not found.");
  if (supplierId !== null) {
    const supplier = await tx.supplier.findUnique({
      where: { orgId_id: { orgId, id: supplierId } },
      select: { id: true },
    });
    if (!supplier) throw new Problem(404, "Supplier not found.");
  }
  if ("warehouseId" in data) {
    const { warehouseId } = data;
    await requireActive(ctx, [warehouseId]);
    const key = { orgId, warehouseId, skuId };
    const where = { orgId_warehouseId_skuId: key };
    const before =
      (await tx.supplierPreference.findUnique({ where }))?.supplierId ?? null;
    if (before === supplierId) return { changed: false };
    if (before !== data.previous)
      throw new Problem(
        409,
        "Supplier preference changed. Refresh and review.",
      );
    if (supplierId)
      await tx.supplierPreference.upsert({
        where,
        create: { ...key, supplierId },
        update: { supplierId },
      });
    else await tx.supplierPreference.delete({ where });
    await tx.audit.create({
      data: {
        orgId,
        actorId,
        target: skuId,
        action: "replenishment.preference",
        changes: { warehouseId, before, after: supplierId },
      },
    });
  } else {
    const key = { orgId, skuId, supplierId: data.supplierId };
    const where = { orgId_skuId_supplierId: key };
    const old = await tx.supplierConstraint.findUnique({ where });
    const before = { minimum: old?.minimum ?? 0, multiple: old?.multiple ?? 1 };
    const after = { minimum: data.minimum, multiple: data.multiple };
    if (hash(before) === hash(after)) return { changed: false };
    if (hash(before) !== hash(data.previous))
      throw new Problem(409, "Supplier rules changed. Refresh and review.");
    await tx.supplierConstraint.upsert({
      where,
      create: { ...key, ...after },
      update: after,
    });
    await tx.audit.create({
      data: {
        orgId,
        actorId,
        target: skuId,
        action: "replenishment.constraint",
        changes: { supplierId: data.supplierId, before, after },
      },
    });
  }
  return { changed: true };
}

export async function workspace(ctx: Context) {
  const { tx, orgId } = ctx;
  const [positions, preferences, constraints, suppliers, locations, org] =
    await Promise.all([
      planningRows(ctx, {}),
      tx.supplierPreference.findMany({ where: { orgId } }),
      tx.supplierConstraint.findMany({
        where: { orgId },
        orderBy: { supplierId: "asc" },
        select: {
          skuId: true,
          supplierId: true,
          minimum: true,
          multiple: true,
        },
      }),
      tx.supplier.findMany({
        where: { orgId },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      tx.warehouse.findMany({
        where: { orgId, active: true },
        select: { id: true },
      }),
      tx.organization.findUniqueOrThrow({
        where: { id: orgId },
        select: { currency: true },
      }),
    ]);
  const active = new Set(locations.map((w) => w.id));
  const preferred = new Map(
    preferences.map((p) => [pair(p.warehouseId, p.skuId), p.supplierId]),
  );
  const bySku = new Map<string, typeof constraints>();
  for (const c of constraints) {
    const list = bySku.get(c.skuId) ?? [];
    list.push(c);
    bySku.set(c.skuId, list);
  }
  const rows = positions
    .filter((p) => active.has(p.warehouseId))
    .map((p) => {
      const key = pair(p.warehouseId, p.skuId);
      const row = {
        ...p,
        key,
        preferred: preferred.get(key) ?? null,
        constraints: bySku.get(p.skuId) ?? [],
      };
      return { ...row, version: hash([orgId, org.currency, row]) };
    });
  return {
    rows,
    suppliers,
    currency: org.currency,
    asOf: new Date().toISOString(),
  };
}

const selection = z.strictObject({
  key: label,
  version: label,
  supplierId: label,
  reference: label,
  quantity: count.positive(),
  price: z.string(),
  reason: z.string().trim().max(500),
  reviewed: z.boolean(),
});
const submission = z.strictObject({
  requestId: z.uuid(),
  lines: z.array(selection).min(1),
});
type Selection = z.infer<typeof selection>;

export async function convert(ctx: Context, body: unknown) {
  const { tx, orgId, userId: actorId } = ctx;
  const { requestId, lines } = submission.parse(body);
  const payloadHash = hash(lines);
  await orders.lockDraftCreation(ctx);
  const prior = await tx.planningSubmission.findUnique({
    where: { orgId_requestId: { orgId, requestId } },
  });
  if (prior) {
    if (prior.actorId !== actorId || prior.payloadHash !== payloadHash)
      throw new Problem(
        409,
        "This submission already exists with different details.",
      );
    return prior.drafts;
  }
  if (new Set(lines.map((l) => l.key)).size !== lines.length)
    throw new Problem(400, "Select each warehouse and SKU once.");
  const keys = [...lines]
    .map((l) => z.tuple([label, label]).parse(safeKey(l.key)))
    .sort();
  for (const [warehouse, sku] of keys) await lockStock(ctx, warehouse, sku);
  const snapshot = await workspace(ctx);
  const rows = new Map(snapshot.rows.map((r) => [r.key, r]));
  const groups = new Map<
    string,
    {
      warehouseId: string;
      supplierId: string;
      reference: string;
      lines: Selection[];
    }
  >();
  const evidence = [];
  for (const line of lines) {
    const row = rows.get(line.key);
    if (
      !row?.coverage ||
      row.version !== line.version ||
      !row.coverage.required
    )
      throw new Problem(
        409,
        "Planning evidence changed. Refresh and review your selection.",
      );
    if (!snapshot.suppliers.some((s) => s.id === line.supplierId))
      throw new Problem(400, "Choose an available supplier.");
    if (row.draftPurchases && !line.reviewed)
      throw new Problem(409, "Review existing drafts before continuing.");
    const rule = row.constraints.find((c) => c.supplierId === line.supplierId);
    const minimum = rule?.minimum ?? 0,
      multiple = rule?.multiple ?? 1;
    const suggested = worksheetQuantity(
      row.coverage.remaining,
      minimum,
      multiple,
    );
    if (
      (line.quantity < minimum || line.quantity % multiple !== 0) &&
      !line.reason
    )
      throw new Problem(
        400,
        "Record a reason for departing from supplier constraints.",
      );
    const key = pair(row.warehouseId, line.supplierId);
    const group = groups.get(key) ?? {
      warehouseId: row.warehouseId,
      supplierId: line.supplierId,
      reference: line.reference,
      lines: [] as Selection[],
    };
    if (group.reference !== line.reference)
      throw new Problem(400, "Use one reference per supplier and destination.");
    group.lines.push(line);
    if (group.lines.length > 50)
      throw new Problem(400, "Reduce each draft to 50 lines or fewer.");
    groups.set(key, group);
    evidence.push({ row, suggested, selection: line });
  }
  const drafts = [];
  for (const group of groups.values()) {
    const input = orders.draft.parse({
      ...group,
      lines: group.lines.map((l) => ({
        skuId: rows.get(l.key)!.skuId,
        ordered: l.quantity,
        price: l.price,
      })),
    });
    const order = await orders.create(ctx, input);
    drafts.push({
      id: order.id,
      reference: order.reference,
      lines: order.lines.map((l) => ({ id: l.id, skuId: l.skuId })),
    });
  }
  const changes = JSON.parse(
    JSON.stringify({ currency: snapshot.currency, evidence, drafts }),
  ) as Prisma.InputJsonValue;
  await tx.audit.create({
    data: {
      orgId,
      actorId,
      target: requestId,
      action: "replenishment.purchase",
      changes,
    },
  });
  await tx.planningSubmission.create({
    data: { orgId, actorId, requestId, payloadHash, drafts },
  });
  return drafts;
}

function safeKey(value: string) {
  try {
    return JSON.parse(value);
  } catch {
    throw new Problem(400, "Invalid planning selection.");
  }
}
