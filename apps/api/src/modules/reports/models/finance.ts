import { type Context, Problem } from "../../../domain";
import { documentBalances } from "../../finance/models/ledger";
import { dec } from "../../finance/models/tax";
import { valuation } from "../../valuation/models/report";
import { day, includes, searched, type Filters, type Row } from "./table";

export async function finance(
  { orgId, tx }: Context,
  f: Filters,
  report: string,
) {
  const docs = await tx.financeDocument.findMany({
    where: {
      orgId,
      postedAt: { not: null },
      effective: {
        lte: f.to && report !== "reconciliation" ? new Date(f.to) : undefined,
      },
    },
    include: { lines: true, entries: true, reconciliation: true },
    orderBy: [{ effective: "asc" }, { id: "asc" }],
  });
  const balances = documentBalances(docs);
  const rows: Row[] = [];
  const legs: Row[] = [];
  const closing: Record<string, string> = { Cash: "0.00", Bank: "0.00" };
  for (const d of docs) {
    const reference = d.reference || d.number || d.id;
    if (
      !includes([reference, d.number, d.id].join(" "), f.reference) ||
      !includes(d.partyName, f.party) ||
      (f.type && d.kind !== f.type)
    )
      continue;
    const base = {
      date: day(d.effective),
      reference,
      type: d.kind,
      party: d.partyName,
      currency: d.currency,
    };
    const sources = [{ kind: "Finance", id: d.id }];
    if (report === "outstanding") {
      const balance = balances.get(d.id);
      if (balance && !balance.isZero())
        rows.push({ cells: { ...base, balance: balance.toFixed(2) }, sources });
    } else if (report === "reconciliation") {
      const status = d.reconciliation ? "Matched" : "Awaiting match";
      if (
        d.entries.length &&
        (!f.status
          ? status === "Awaiting match"
          : f.status === "All" || f.status === status)
      )
        rows.push({
          cells: { ...base, status, amount: d.amount.toFixed(2) },
          sources,
        });
    } else
      for (const e of d.entries) {
        if (f.account && f.account !== e.account) continue;
        const external = d.kind !== "Opening" && d.kind !== "Transfer";
        const row = {
          cells: {
            ...base,
            account: e.account,
            amount: e.amount.toFixed(2),
            external: external ? e.amount.toFixed(2) : "0.00",
          },
          sources,
        };
        if (!searched([row], f).length) continue;
        legs.push(row);
        closing[e.account] = dec(closing[e.account]).plus(e.amount).toFixed(2);
        if (!f.from || base.date >= f.from) rows.push(row);
      }
  }
  const selected = searched(rows, f);
  const sum = (column: string, choose: (r: Row) => boolean) =>
    selected
      .filter(choose)
      .reduce((n, r) => n.plus(String(r.cells[column])), dec(0))
      .toFixed(2);
  if (report === "cash") {
    const daily = new Map<string, ReturnType<typeof dec>>();
    for (const r of selected) {
      const date = String(r.cells.date);
      daily.set(
        date,
        (daily.get(date) ?? dec(0)).plus(String(r.cells.external)),
      );
    }
    const metric = f.metric;
    const detail =
      metric === "Cash" || metric === "Bank"
        ? legs.filter((r) => r.cells.account === metric)
        : selected.filter((r) =>
            metric === "inflow"
              ? Number(r.cells.external) > 0
              : metric === "outflow"
                ? Number(r.cells.external) < 0
                : true,
          );
    return {
      rows: detail.filter((r) => !f.point || r.cells.date === f.point),
      points: [...daily].map(([date, value]) => ({
        date,
        value: value.toFixed(2),
      })),
      totals: {
        inflow: sum("external", (r) => Number(r.cells.external) > 0),
        outflow: dec(sum("external", (r) => Number(r.cells.external) < 0))
          .negated()
          .toFixed(2),
        ...closing,
      },
    };
  }
  if (report === "outstanding")
    return {
      rows: selected,
      totals: {
        receivables: sum("balance", (r) => r.cells.type === "Invoice"),
        payables: sum("balance", (r) => r.cells.type === "Bill"),
      },
    };
  return { rows: selected, totals: { count: selected.length } };
}

export async function margin(ctx: Context, f: Filters) {
  if (!f.to) throw new Problem(422, "Choose a valuation cutoff.");
  const end = await valuation(ctx, { through: f.to, evidenceAt: f.evidenceAt });
  const prior = f.from
    ? await valuation(ctx, {
        through: day(new Date(Date.parse(f.from) - 86400000)),
        evidenceAt: f.evidenceAt ?? end.evidenceAt,
      })
    : null;
  // Earlier reconciliation postings may already be inside a signed month in this range.
  const closes = await ctx.tx.valuationClose.findMany({
    where: {
      orgId: ctx.orgId,
      through: {
        lt: new Date(f.to),
        gte: f.from ? new Date(f.from) : undefined,
      },
    },
    orderBy: { through: "asc" },
    select: { report: true },
  });
  type Snapshot = Pick<typeof end, "adjustmentDate" | "results">;
  const reconciliations = [
    ...closes.map((c) => c.report as unknown as Snapshot),
    end,
  ].filter(
    (r) =>
      r.adjustmentDate &&
      (!f.from || r.adjustmentDate >= f.from) &&
      r.adjustmentDate <= f.to!,
  );
  const rows: Row[] = [];
  for (const result of end.results) {
    if (f.method && result.method !== f.method) continue;
    const previous = prior?.results.find((r) => r.method === result.method);
    for (const item of result.items) {
      const details = result.rows.filter(
        (r) => r.sku === item.sku && r.unit === item.unit,
      );
      if (f.skuId && !details.some((r) => r.skuId === f.skuId)) continue;
      const before = previous?.items.find(
        (i) => i.sku === item.sku && i.unit === item.unit,
      );
      const change = (k: "netSales" | "cogs" | "grossProfit") =>
        dec(item[k])
          .minus(before?.[k] ?? 0)
          .toFixed(2);
      const forwarded = reconciliations.flatMap((r) =>
        r.results
          .find((m) => m.method === result.method)!
          .closedChanges.filter(
            (change) => change.sku === item.sku && change.unit === item.unit,
          )
          .map((change) => ({ ...change, adjustmentDate: r.adjustmentDate })),
      );
      const sources = details.map((r) => ({
        kind: r.link,
        id: r.sourceId,
        skuId: r.skuId,
        warehouseId: r.warehouse,
        label: r.reference,
      }));
      const movementIds = new Set(details.map((r) => r.id));
      const adjustments = end.adjustments.filter((a) =>
        movementIds.has(a.movementId),
      );
      rows.push({
        cells: {
          method: result.method,
          sku: item.sku,
          unit: item.unit,
          currency: end.currency,
          inventory: item.inventory,
          netSales: change("netSales"),
          cogs: change("cogs"),
          grossProfit: change("grossProfit"),
          forwardedInventory: forwarded
            .reduce((n, r) => n.plus(r.inventory), dec(0))
            .toFixed(2),
          forwardedCogs: forwarded
            .reduce((n, r) => n.plus(r.cogs), dec(0))
            .toFixed(2),
        },
        evidence: { movements: details, forwarded, adjustments },
        sources: [
          ...sources,
          ...adjustments.map((a) => ({
            kind: "Finance",
            id: a.sourceId,
            label: a.reference,
          })),
        ],
      });
    }
  }
  const selected = searched(rows, f);
  const methodTotals = end.results
    .filter((r) => !f.method || r.method === f.method)
    .map((r) => {
      const items = selected.filter((i) => i.cells.method === r.method);
      const sum = (key: string) =>
        items
          .reduce((n, row) => n.plus(String(row.cells[key])), dec(0))
          .toFixed(2);
      return {
        method: r.method,
        currency: end.currency,
        inventory: sum("inventory"),
        cogs: sum("cogs"),
        netSales: sum("netSales"),
        grossProfit: sum("grossProfit"),
      };
    });
  return {
    rows: selected,
    methodTotals,
    totals: {},
    through: end.through,
    evidenceAt: end.evidenceAt,
    close: end.close,
    notices: [...end.notices, ...(prior?.notices ?? [])],
  };
}
