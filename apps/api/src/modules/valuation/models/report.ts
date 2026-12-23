import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { type Context, Problem } from "../../../domain";
import { calculate, methods, type Event, type Notice } from "./cost";
import { history } from "./history";
import { dec } from "../../finance/models/tax";
import { businessDate } from "../../inventory/models/stock";

export const selection = z.object({
  through: z.iso.date(),
  evidenceAt: z.iso.datetime({ offset: true }).optional(),
});
export const finalisation = selection
  .required()
  .extend({ version: z.string().length(64) });
type Selection = z.infer<typeof selection>;
type History = Awaited<ReturnType<typeof history>>;
const day = (d: Date) => d.toISOString().slice(0, 10);
const metrics = [
  "inventory",
  "cogs",
  "loss",
  "netSales",
  "grossProfit",
] as const;
function compare(
  input: History,
  through: string,
  prior?: { through: string; results: ReturnType<typeof calculate>[] },
) {
  const notices = [...input.notices];
  const events = input.events.filter((e) => e.date <= through);
  const results = methods.map((method, index) => {
    const result = calculate(method, events, notices);
    const baseline = prior?.results[index];
    const revised =
      prior &&
      calculate(
        method,
        events.filter((e) => e.date <= prior.through),
        [],
      );
    const change = (a: typeof result, b?: typeof result) =>
      Object.fromEntries(
        metrics.map((k) => [
          k,
          dec(a[k])
            .minus(b?.[k] ?? 0)
            .toFixed(2),
        ]),
      );
    const items = new Map<
      string,
      {
        sku: string;
        unit: string;
        quantity: number;
        inventory: string;
        cogs: string;
        netSales: string;
        loss: string;
        grossProfit: string;
      }
    >();
    for (const row of result.rows) {
      const key = JSON.stringify([row.sku, row.unit]);
      const item = items.get(key) ?? {
        sku: row.sku,
        unit: row.unit,
        quantity: 0,
        inventory: "0",
        cogs: "0",
        netSales: "0",
        grossProfit: "0",
        loss: "0",
      };
      item.quantity += row.quantity;
      for (const k of ["inventory", "cogs", "netSales", "loss"] as const)
        item[k] = dec(item[k]).plus(row[k]).toFixed(2);
      item.grossProfit = dec(item.netSales).minus(item.cogs).toFixed(2);
      items.set(key, item);
    }
    const signedRows = new Map(baseline?.rows.map((r) => [r.id, r]));
    const closedChanges = (revised?.rows ?? [])
      .map((r) => {
        const signed = signedRows.get(r.id);
        return {
          movementId: r.id,
          sourceId: r.sourceId,
          link: r.link,
          reference: r.reference,
          sku: r.sku,
          unit: r.unit,
          warehouse: r.warehouse,
          effective: r.date,
          postedAt: r.at,
          inventory: dec(r.inventory)
            .minus(signed?.inventory ?? 0)
            .toFixed(2),
          cogs: dec(r.cogs)
            .minus(signed?.cogs ?? 0)
            .toFixed(2),
          netSales: dec(r.netSales)
            .minus(signed?.netSales ?? 0)
            .toFixed(2),
          loss: dec(r.loss)
            .minus(signed?.loss ?? 0)
            .toFixed(2),
        };
      })
      .filter((r) =>
        [r.inventory, r.cogs, r.netSales, r.loss].some((v) => !dec(v).isZero()),
      );
    return {
      ...result,
      closedChanges,
      items: [...items.values()],
      period: change(result, baseline),
      forwarded: revised ? change(revised, baseline) : null,
    };
  });
  return {
    results,
    notices: [...new Map(notices.map((n) => [JSON.stringify(n), n])).values()],
  };
}
type Stored = {
  through: string;
  evidenceAt: string;
  currency: string;
  adjustments: History["adjustments"];
  notices: Notice[];
  results: ReturnType<typeof compare>["results"];
  previousClose: string | null;
  version: string;
  adjustmentDate: string | null;
  newSources: string[];
  reliableCost: boolean;
  completeRevenue: boolean;
};
const fingerprint = (report: unknown) =>
  createHash("sha256").update(JSON.stringify(report)).digest("hex");
export async function valuation(
  ctx: Context,
  query: Selection,
  closeVersion?: string,
) {
  const { tx, orgId, userId } = ctx;
  const through = new Date(query.through);
  const evidenceAt = query.evidenceAt ? new Date(query.evidenceAt) : new Date();
  if (evidenceAt > new Date())
    throw new Problem(
      422,
      "Select evidence available through the current time.",
    );
  const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });
  if (query.through > businessDate(new Date(), org.timezone))
    throw new Problem(422, "Select a valuation date through today.");
  const sealed = await tx.valuationClose.findFirst({
    where: { orgId, through: { gte: through } },
    orderBy: { through: "asc" },
  });
  const metadata = (c: NonNullable<typeof sealed>) => ({
    closedAt: c.closedAt.toISOString(),
    closedBy: c.closedBy,
    through: day(c.through),
  });
  if (sealed && day(sealed.through) === query.through) {
    const saved = sealed.report as unknown as Stored;
    if (closeVersion && closeVersion !== saved.version)
      throw new Problem(
        409,
        "This date already has a different signed preview.",
      );
    return { ...saved, close: metadata(sealed) };
  }
  if (sealed && closeVersion)
    throw new Problem(409, "This date is inside a signed period.");
  const previous = await tx.valuationClose.findFirst({
    where: { orgId, through: { lt: through } },
    orderBy: { through: "desc" },
  });
  if (previous && evidenceAt < previous.evidenceAt)
    throw new Problem(
      422,
      "Choose an evidence cutoff on or after the preceding close.",
    );
  // For an interim date within a signed period take the frozen movement inputs from that snapshot.
  let input: History;
  if (sealed) {
    const saved = sealed.report as unknown as Stored;
    const events: Event[] = saved.results[0].rows.filter(
      (e) => e.date <= query.through,
    );
    const ids = new Set(events.map((e) => e.sourceId));
    const adjustments = saved.adjustments.filter((a) => ids.has(a.receiptId));
    adjustments.forEach((a) => ids.add(a.sourceId));
    input = {
      currency: saved.currency,
      events,
      adjustments,
      notices: saved.notices.filter((n) => ids.has(n.sourceId)),
    };
  } else input = await history(ctx, query.through, evidenceAt);
  const prior = previous?.report as unknown as Stored | undefined;
  const comparison = compare(input, query.through, prior);
  const next = previous && new Date(previous.through.getTime() + 86400000);
  const known = new Set(prior?.adjustments.map((a) => a.portion));
  const oldMovements = new Set(prior?.results[0].rows.map((r) => r.id));
  const closedMovements = new Set(
    input.events
      .filter((e) => prior && e.date <= prior.through)
      .map((e) => e.id),
  );
  const report = {
    through: query.through,
    evidenceAt: (sealed?.evidenceAt ?? evidenceAt).toISOString(),
    currency: input.currency,
    previousClose: prior?.through ?? null,
    adjustmentDate: next && day(next),
    newSources: [
      ...new Set([
        ...input.adjustments
          .filter(
            (a) => closedMovements.has(a.movementId) && !known.has(a.portion),
          )
          .map((a) => a.sourceId),
        ...input.events
          .filter((e) => closedMovements.has(e.id) && !oldMovements.has(e.id))
          .map((e) => e.sourceId),
      ]),
    ],
    reliableCost: !comparison.notices.some((n) => n.blocking),
    completeRevenue: !comparison.notices.some((n) =>
      n.message.startsWith("Match dispatch"),
    ),
    adjustments: input.adjustments,
    ...comparison,
  };
  const version = fingerprint(report);
  const result = { ...report, version };
  if (closeVersion) {
    if (version !== closeVersion)
      throw new Problem(
        409,
        "Valuation evidence changed. Refresh and review the preview.",
      );
    const blockers = result.notices.filter((n) => n.blocking);
    if (blockers.length)
      throw new Problem(
        409,
        blockers.map((n) => n.sourceId + " " + n.message).join("\n"),
      );
    const closed = await tx.valuationClose.create({
      data: {
        orgId,
        through,
        evidenceAt,
        closedBy: userId,
        report: JSON.parse(JSON.stringify(result)) as Prisma.InputJsonValue,
      },
    });
    return { ...result, close: metadata(closed) };
  }
  return { ...result, close: sealed ? metadata(sealed) : null };
}

// Compute the marginal effect of one immutable portion in its evidence order.
// Comparing consecutive versions also assigns any rounding residual exactly once.
export async function portionImpact(
  ctx: Context,
  query: Selection,
  portionId: string,
) {
  const report = await valuation(ctx, query);
  const index = report.adjustments.findIndex((a) => a.portion === portionId);
  if (index < 0)
    throw new Problem(404, "Adjustment is outside the selected report.");
  const adjustment = report.adjustments[index];
  const row = report.results[0].rows.find(
    (r) => r.id === adjustment.movementId,
  )!;
  const events = report.results[0].rows.filter(
    (r) => r.sku === row.sku && r.unit === row.unit,
  );
  const differences = new Map<string, string>();
  for (const a of report.adjustments.slice(0, index))
    differences.set(
      a.movementId,
      dec(differences.get(a.movementId) ?? 0)
        .plus(a.delta)
        .toString(),
    );
  const before = events
    .filter(
      (e) =>
        e.kind !== "Supplier return credit" ||
        report.adjustments.slice(0, index).some((a) => a.portion === e.id),
    )
    .map((e) => ({ ...e, difference: differences.get(e.id) }));
  differences.set(
    row.id,
    dec(differences.get(row.id) ?? 0)
      .plus(adjustment.delta)
      .toString(),
  );
  const after = events
    .filter(
      (e) =>
        e.kind !== "Supplier return credit" ||
        report.adjustments.slice(0, index + 1).some((a) => a.portion === e.id),
    )
    .map((e) => ({ ...e, difference: differences.get(e.id) }));
  return methods.map((method) => {
    const original = calculate(method, before, []);
    const revised = calculate(method, after, []);
    const old = new Map(original.rows.map((r) => [r.id, r]));
    const diff = (a: string, b?: string) =>
      dec(a)
        .minus(b ?? 0)
        .toFixed(2);
    const rows = revised.rows
      .map((r) => ({
        sourceId: r.sourceId,
        reference: r.reference,
        date: r.date,
        kind: r.kind,
        inventory: diff(r.inventory, old.get(r.id)?.inventory),
        cogs: diff(r.cogs, old.get(r.id)?.cogs),
        loss: diff(r.loss, old.get(r.id)?.loss),
      }))
      .filter((r) =>
        [r.inventory, r.cogs, r.loss].some((v) => !dec(v).isZero()),
      );
    return {
      method,
      inventory: diff(revised.inventory, original.inventory),
      cogs: diff(revised.cogs, original.cogs),
      loss: diff(revised.loss, original.loss),
      rows,
    };
  });
}
