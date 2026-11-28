import { receiptEvidence, linkedDocuments, creditReturns } from "./evidence";
import { register, confirmAbsent } from "./registration";
import { Router } from "express";
import { z } from "zod";
import { approvalState, reconcile, reviewDraft } from "./controls";
import { scoped, label, Problem } from "../../http";
import {
  audit,
  conflict,
  detail,
  json,
  lock,
  one,
  outstanding,
  documentBalances,
} from "./ledger";
import { date, document, profile, taxCode } from "./input";
import { attemptDispatch, post, prepare, resolveDispatch } from "./posting";
import { dec } from "./tax";

import { valuation, selection, finalisation, portionImpact } from "../valuation/report";
const router = Router();
router.get("/valuation", scoped("valuationView", (ctx,r) => valuation(ctx,selection.parse(r.query))));
router.get("/valuation/portions/:id", scoped("valuationView", (ctx,r) => portionImpact(ctx,selection.parse(r.query),label.parse(r.params.id))));
router.get("/valuation/export", scoped("valuationView", (ctx,r) => valuation(ctx,selection.parse(r.query))));
router.post("/valuation/close", scoped("valuationClose", (ctx,r) => {
  const input=finalisation.parse(r.body);
  return valuation(ctx,input,input.version);
}));
router.get(
  "/linked/:id",
  scoped("view", (c, r) => linkedDocuments(c, label.parse(r.params.id))),
);
router.get("/receipt-evidence", scoped("view", receiptEvidence));
router.get(
  "/setup",
  scoped("view", async ({ tx, orgId }) => ({
    profile: await tx.financeProfile.findUnique({ where: { orgId } }),
    codes: await tx.taxCode.findMany({
      where: { orgId },
      orderBy: { effective: "desc" },
    }),
  })),
);
router.put(
  "/setup",
  scoped("financePost", async (ctx, r) => {
    const data = profile.parse(r.body);
    await lock(ctx);
    const org = await ctx.tx.organization.findUniqueOrThrow({
      where: { id: ctx.orgId },
    });
    if (org.currency !== "INR")
      conflict("The India verification profile requires INR.");
    const previous = await ctx.tx.financeProfile.findUnique({
      where: { orgId: ctx.orgId },
    });
    const live = data.mode === "Live GST";
    if (ctx.role !== "Owner" && (live || previous?.mode === "Live GST") &&
        (previous?.mode !== data.mode || previous.series !== data.series || previous.cutover.toISOString().slice(0,10) !== data.cutover))
      throw new Problem(403,"The Owner must confirm live activation, series and cutover changes.");
    if (
      live &&
      (process.env.PQERP_LIVE_INVOICE_ORG !== ctx.orgId ||
        !data.approvalReference ||
        data.irp === "Unconfirmed")
    )
      conflict(
        "Live issuance requires the approved organisation, accountant confirmation reference and confirmed IRP applicability.",
      );
    if (
      live &&
      data.registrations.some(
        (r) =>
          !r.address ||
          !/^\d{2}[A-Z0-9]{13}$/.test(r.registration) ||
          r.state !== r.registration.slice(0, 2),
      )
    )
      conflict("Confirm each seller GSTIN, registered address and state.");
    if (
      previous &&
      (previous.mode === "Live GST") !== live &&
      (await ctx.tx.financeDocument.count({
        where: {
          orgId: ctx.orgId,
          postedAt: { not: null },
          kind: { not: "External invoice" },
        },
      }))
    )
      conflict(
        "Keep posted verification and live ledgers in separate organisations.",
      );
    const first = data.registrations[0];
    const settings = {
      registration: first.registration,
      state: first.state,
      unionTerritory: first.unionTerritory,
      basis: data.basis,
      mode: data.mode,
      rounding: data.rounding,
      series: data.series,
      cutover: date(data.cutover),
      jurisdiction: json(data),
    };
    const result = await ctx.tx.financeProfile.upsert({
      where: { orgId: ctx.orgId },
      create: { ...settings, orgId: ctx.orgId },
      update: settings,
    });
    await audit(ctx, ctx.orgId, "setup.saved", data);
    return result;
  }),
);
router.post(
  "/codes",
  scoped("financePost", async (ctx, r) => {
    const input = taxCode.parse(r.body);
    await lock(ctx);
    const settings = await ctx.tx.financeProfile.findUniqueOrThrow({
      where: { orgId: ctx.orgId },
    });
    if (
      !profile
        .parse(settings.jurisdiction)
        .registrations.some((s) => s.registration === input.registration)
    )
      conflict("Unknown seller registration.");
    const result = await ctx.tx.taxCode.create({
      data: { ...input, orgId: ctx.orgId, effective: date(input.effective) },
    });
    await audit(ctx, result.id, "tax.created", input);
    return result;
  }),
);
router.put(
  "/classification/:id",
  scoped("financePost", async (ctx, r) => {
    await lock(ctx);
    const id = label.parse(r.params.id),
      classification = label.parse(r.body.classification);
    const result = await ctx.tx.sku.update({
      where: { orgId_id: { id, orgId: ctx.orgId } },
      data: { classification },
    });
    await audit(ctx, id, "sku.classified", { classification });
    return result;
  }),
);
router.get(
  "/documents",
  scoped(
    "view",
    async (ctx) => {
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
    },
    30000,
  ),
);
router.get(
  "/documents/:id",
  scoped("view", async (ctx, r) => {
    const id = label.parse(r.params.id);
    const d = await one(ctx, id);
    return {
      ...d,
      approval: await approvalState(ctx,d),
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
  }),
);
router.post(
  "/documents",
  scoped("draft", (c, r) => prepare(c, document.parse(r.body))),
);
router.put(
  "/documents/:id",
  scoped("draft", (c, r) =>
    prepare(c, document.parse(r.body), label.parse(r.params.id), label.optional().parse(r.body.expectedFingerprint)),
  ),
);
router.post(
  "/documents/:id/post",
  scoped(
    "receiptPost",
    (c, r) =>
      post(c, label.parse(r.params.id), label.parse(r.body.fingerprint)),
    30000,
  ),
);
router.post(
  "/documents/:id/register",
  scoped("financePost", (c, r) =>
    register(
      c,
      label.parse(r.params.id),
      z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional()
        .parse(r.body.irn),
    ),
  ),
);
router.post(
  "/documents/:id/dispatch",
  scoped(
    "post",
    (c, r) =>
      attemptDispatch(
        c,
        label.parse(r.params.id),
        z.iso.date().optional().parse(r.body.effective),
      ),
    30000,
  ),
);
router.post(
  "/documents/:id/resolve",
  scoped("financePost", (c, r) =>
    resolveDispatch(c, label.parse(r.params.id), label.parse(r.body.reason)),
  ),
);
router.get(
  "/flow",
  scoped("view", async ({ tx, orgId }, r) => {
    const range = z
      .object({ from: z.iso.date().optional(), to: z.iso.date().optional() })
      .parse(r.query);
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
  }),
);
router.post(
  "/documents/:id/registration-absent",
  scoped("financePost", (c, r) =>
    confirmAbsent(c, label.parse(r.params.id), label.parse(r.body.reference)),
  ),
);
router.get(
  "/documents/:id/returns",
  scoped("view", (c, r) => creditReturns(c, label.parse(r.params.id))),
);
router.post("/documents/:id/review",scoped("financePost",(ctx,r)=>reviewDraft(ctx,label.parse(r.params.id),r.body)));
router.post("/documents/:id/reconcile",scoped("reconcile",(ctx,r)=>reconcile(ctx,label.parse(r.params.id),r.body)));
export default router;
