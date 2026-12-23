import { type Context } from "../../../domain";
import { dec, sum } from "./tax";
// Retain gross estimates on the receipt. M5 chooses how differences affect inventory and COGS.
export async function receiptEvidence({ orgId, tx }: Context) {
  const receipts = await tx.receipt.findMany({
    where: { orgId, postedAt: { not: null }, purchase: { isNot: null } },
    include: {
      sku: true,
      movement: { include: { reversal: true } },
      purchase: { include: { delivery: true } },
    },
  });
  const portions = await tx.financePortion.findMany({
    where: {
      orgId,
      document: { postedAt: { not: null }, kind: { in: ["Bill", "Credit"] } },
    },
    include: { document: true },
  });
  return receipts.map((r) => {
    const matches = portions.filter(
      (p) => p.document.kind === "Bill" && p.sourceId === r.id,
    );
    const ids = new Set(matches.map((p) => p.id));
    const credits = portions.filter(
      (p) => p.document.kind === "Credit" && ids.has(p.sourceId),
    );
    const quantity = matches.reduce((n, p) => n + p.quantity, 0);
    const values = (v: typeof portions, field: string) =>
      v.map((p) => (p.evidence as Record<string, string | null>)[field] ?? "0");
    const cost = sum(values(matches, "knownCost")).minus(
      sum(values(credits, "costCredit")),
    );
    return {
      receiptId: r.id,
      reference: r.purchase!.delivery.reference,
      sku: r.sku.code,
      received: r.received,
      movementId: r.movement?.id,
      original: dec(r.cost).times(r.quantity).toFixed(2),
      quantity: r.quantity,
      matched: quantity,
      eligible: r.movement?.reversal ? 0 : r.quantity - quantity,
      knownCost: cost.toFixed(2),
      difference: cost.minus(dec(r.cost).times(quantity)).toFixed(2),
      unresolved:
        credits.some(
          (c) =>
            (c.evidence as { costCredit: string | null }).costCredit === null,
        ) ||
        matches.some((m) =>
          (
            m.evidence as {
              components: { amount: string; recoverability: string }[];
            }
          ).components?.some(
            (c) => c.recoverability === "Unresolved" && dec(c.amount).gt(0),
          ),
        ),
      documents: [...matches, ...credits].map((p) => ({
        id: p.documentId,
        reference: p.document.reference,
      })),
    };
  });
}

export async function linkedDocuments(ctx: Context, id: string) {
  const { tx, orgId } = ctx;
  const shipment = await tx.shipmentLine.findFirst({
    where: { orgId, issueId: id },
  });
  const originals = await tx.financeDocument.findMany({
    where: {
      orgId,
      postedAt: { not: null },
      OR: [
        { lines: { some: { sourceId: id } } },
        ...(shipment ? [{ shipmentId: shipment.shipmentId }] : []),
      ],
    },
  });
  return tx.financeDocument.findMany({
    where: {
      orgId,
      OR: [
        { id: { in: originals.map((d) => d.id) } },
        { sourceId: { in: originals.map((d) => d.id) } },
      ],
    },
    select: { id: true, reference: true, number: true, kind: true },
  });
}

export async function creditReturns(ctx: Context, documentId: string) {
  const doc = await ctx.tx.financeDocument.findFirstOrThrow({
    where: { orgId: ctx.orgId, id: documentId },
    include: { lines: true },
  });
  const ids = doc.lines.map((l) => l.sourceId);
  if (doc.kind !== "Bill" && !doc.shipmentId) return [];
  const movements = await ctx.tx.movement.findMany({
    where:
      doc.kind === "Bill"
        ? { receipt: { orgId: ctx.orgId, id: { in: ids } } }
        : {
            issue: {
              orgId: ctx.orgId,
              shipment: { shipmentId: doc.shipmentId! },
            },
          },
    include: {
      issue: { include: { shipment: true } },
      returns: { where: { orgId: ctx.orgId, status: "POSTED" } },
    },
  });
  return movements.flatMap((m) =>
    m.returns.map((r) => ({
      id: r.id,
      sourceId: m.receiptId ?? m.issue!.shipment!.lineId,
      quantity: r.quantity,
      reason: r.reason,
    })),
  );
}
