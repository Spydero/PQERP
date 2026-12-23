import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { type Context, Problem } from "../../../domain";
import { dec } from "./tax";

export const json = (value: unknown): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(value));
export function conflict(message: string): never {
  throw new Problem(409, message);
}
export const fingerprint = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
export async function lock({ tx, orgId }: Context) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${"finance:" + orgId},0))`;
}
export async function audit(
  { tx, orgId, userId }: Context,
  target: string,
  action: string,
  changes: unknown,
) {
  await tx.audit.create({
    data: {
      orgId,
      actorId: userId,
      target,
      action: "finance." + action,
      changes: json(changes),
    },
  });
}
export const detail = {
  lines: { orderBy: { id: "asc" as const } },
  entries: true,
  review: true,
  reconciliation: true,
};
export const one = ({ tx, orgId }: Context, id: string) =>
  tx.financeDocument.findUniqueOrThrow({
    where: { orgId_id: { orgId, id } },
    include: detail,
  });
type BalanceDoc = Pick<
  Awaited<ReturnType<typeof one>>,
  "id" | "kind" | "postedAt" | "amount" | "sourceId"
> & { lines: { sourceId: string; amount: Prisma.Decimal }[] };
export function documentBalances(docs: BalanceDoc[]) {
  const posted = docs.filter((d) => d.postedAt);
  const balances = new Map(
    posted
      .filter((d) => d.kind === "Invoice" || d.kind === "Bill")
      .map((d) => [d.id, dec(d.amount)]),
  );
  const credits = new Map(
    posted.filter((d) => d.kind === "Credit").map((d) => [d.id, d.sourceId]),
  );
  const adjust = (id: string | null | undefined, value: Prisma.Decimal) => {
    if (id && balances.has(id)) balances.set(id, balances.get(id)!.plus(value));
  };
  for (const d of posted) {
    if (d.kind === "Credit") adjust(d.sourceId, d.amount.negated());
    if (d.kind === "Refund") adjust(credits.get(d.sourceId!), d.amount);
    if (d.kind === "Customer receipt" || d.kind === "Supplier payment")
      for (const l of d.lines) adjust(l.sourceId, l.amount.negated());
  }
  return balances;
}
export async function outstanding(ctx: Context, id: string, through?: Date) {
  const credits = await ctx.tx.financeDocument.findMany({
    where: {
      orgId: ctx.orgId,
      sourceId: id,
      kind: "Credit",
      postedAt: { not: null },
    },
    select: { id: true },
  });
  const records = await ctx.tx.financeDocument.findMany({
    where: {
      orgId: ctx.orgId,
      postedAt: { not: null },
      effective: through ? { lte: through } : undefined,
      OR: [
        { id },
        { sourceId: id },
        { sourceId: { in: credits.map((c) => c.id) } },
        { lines: { some: { sourceId: id } } },
      ],
    },
    select: {
      id: true,
      kind: true,
      postedAt: true,
      amount: true,
      sourceId: true,
      lines: { select: { sourceId: true, amount: true } },
    },
  });
  const balance = documentBalances(records).get(id);
  if (!balance) conflict("Select a posted invoice or supplier bill.");
  return balance;
}
export function unique(ids: string[]) {
  if (new Set(ids).size !== ids.length)
    conflict("Choose each source once per document.");
}
