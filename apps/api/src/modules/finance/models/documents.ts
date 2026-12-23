import type { Context } from "../../../domain";
import { z } from "zod";
import { date } from "./input";
import { approvalState } from "./controls";
import {
  lock,
  detail,
  documentBalances,
  one,
  outstanding,
  conflict,
} from "./ledger";
import { dec } from "./tax";

export async function list(ctx: Context) {
  await lock(ctx);
  const docs = await ctx.tx.financeDocument.findMany({
    where: { orgId: ctx.orgId },
    include: detail,
    orderBy: [{ effective: "desc" }, { id: "desc" }],
  });
  const balances = documentBalances(docs);
  return docs.map((d) => ({
    ...d,
    outstanding: balances.get(d.id)?.toFixed(2) ?? null,
  }));
}

export async function read(ctx: Context, id: string) {
  const d = await one(ctx, id);
  return {
    ...d,
    approval: await approvalState(ctx, d),
    outstanding:
      d.postedAt && ["Invoice", "Bill"].includes(d.kind)
        ? (await outstanding(ctx, id)).toFixed(2)
        : null,
    events: await ctx.tx.audit.findMany({
      where: { orgId: ctx.orgId, target: id },
      include: { actor: { select: { name: true } } },
      orderBy: { at: "asc" },
    }),
  };
}
export const rangeInput = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

export async function flow(
  { tx, orgId }: Context,
  range: z.infer<typeof rangeInput>,
) {
  if (range.from && range.to && range.from > range.to)
    conflict("Start date follows end date.");
  const entries = await tx.cashEntry.findMany({
    where: {
      orgId,
      document: {
        postedAt: { not: null },
        effective: { lte: range.to ? date(range.to) : undefined },
      },
    },
    include: {
      document: {
        select: {
          kind: true,
          reference: true,
          effective: true,
          partyName: true,
          postedAt: true,
        },
      },
    },
    orderBy: [{ document: { effective: "asc" } }, { id: "asc" }],
  });
  const balances: Record<string, string> = { Cash: "0.00", Bank: "0.00" };
  let opening = dec(0),
    inflow = dec(0),
    outflow = dec(0);
  const rows = [];
  for (const e of entries) {
    balances[e.account] = dec(balances[e.account]).plus(e.amount).toFixed(2);
    if (range.from && e.document.effective < date(range.from)) {
      opening = opening.plus(e.amount);
      continue;
    }
    if (e.document.kind === "Opening") opening = opening.plus(e.amount);
    else if (e.document.kind !== "Transfer") {
      if (e.amount.gt(0)) inflow = inflow.plus(e.amount);
      else outflow = outflow.minus(e.amount);
    }
    rows.push(e);
  }
  return {
    opening: opening.toFixed(2),
    inflow: inflow.toFixed(2),
    outflow: outflow.toFixed(2),
    closing: opening.plus(inflow).minus(outflow).toFixed(2),
    balances,
    rows,
  };
}
