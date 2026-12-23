import { z } from "zod";
import { AfterCommit, label, Problem, type Context } from "../../../domain";
import { audit, conflict, lock, one } from "./ledger";
import { dec } from "./tax";

type Document = Awaited<ReturnType<typeof one>>;
export async function approvalState(ctx: Context, doc: Document) {
  const policy = await ctx.tx.organization.findUniqueOrThrow({
    where: { id: ctx.orgId },
    select: { allowSoleOwner: true, transferReviewAmount: true },
  });
  const covered =
    ["Refund", "Supplier payment"].includes(doc.kind) ||
    (doc.kind === "Transfer" &&
      policy.transferReviewAmount !== null &&
      dec((doc.input as { amount: string }).amount).gte(
        policy.transferReviewAmount,
      ));
  if (!covered || doc.postedAt) return null;
  const authors = await ctx.tx.audit.findMany({
    where: {
      orgId: ctx.orgId,
      target: doc.id,
      action: { in: ["finance.draft.created", "finance.draft.revised"] },
    },
    select: { actorId: true },
    distinct: ["actorId"],
  });
  if (!authors.length)
    conflict("Draft history is missing. Review the source before posting.");
  const review = doc.review;
  const reviewer =
    review &&
    (await ctx.tx.member.findUnique({
      where: {
        orgId_userId: { orgId: ctx.orgId, userId: review.actorId },
      },
    }));
  const approved =
    review?.decision === "Approved" &&
    review.fingerprint === doc.fingerprint &&
    reviewer &&
    reviewer.role !== "Operator" &&
    !authors.some((a) => a.actorId === review.actorId);
  const soleOwner =
    policy.allowSoleOwner &&
    ctx.role === "Owner" &&
    (await ctx.tx.member.count({ where: { orgId: ctx.orgId } })) === 1;
  return {
    approved: Boolean(approved),
    soleOwner,
    decision: review?.decision ?? "Pending",
    canReview:
      ctx.role !== "Operator" && !authors.some((a) => a.actorId === ctx.userId),
  };
}
export async function reviewDraft(ctx: Context, id: string, body: unknown) {
  const input = z
    .object({
      fingerprint: label,
      decision: z.enum(["Approved", "Rejected"]),
      reason: z.string().trim().max(500).default(""),
    })
    .parse(body);
  if (input.decision === "Rejected" && !input.reason)
    conflict("Enter the reason for rejection.");
  await lock(ctx);
  const doc = await one(ctx, id);
  if (doc.fingerprint !== input.fingerprint)
    conflict("Draft changed. Review the current version.");
  const state = await approvalState(ctx, doc);
  if (!state?.canReview)
    throw new Problem(
      403,
      "A different Owner or Admin must review this draft.",
    );
  if (
    doc.review?.decision === input.decision &&
    doc.review.actorId === ctx.userId &&
    doc.review.reason === input.reason &&
    doc.review.fingerprint === input.fingerprint
  )
    return doc.review;
  if (doc.review?.decision === "Rejected" && input.decision === "Approved")
    conflict("Revise the rejected draft before approving it.");
  const data = { ...input, actorId: ctx.userId, at: new Date() };
  const review = await ctx.tx.financeReview.upsert({
    where: { documentId: id },
    create: { ...data, documentId: id, orgId: ctx.orgId },
    update: data,
  });
  await audit(ctx, id, "review.decided", data);
  return review;
}
export async function enforceApproval(ctx: Context, doc: Document) {
  if (!["Refund", "Supplier payment", "Transfer"].includes(doc.kind)) return;
  // Serialise a sole-owner decision against membership insertion (organisation FK).
  await ctx.tx
    .$queryRaw`SELECT id FROM "Organization" WHERE id=${ctx.orgId} FOR UPDATE`;
  if (doc.review)
    await ctx.tx
      .$queryRaw`SELECT role FROM "Member" WHERE "orgId"=${ctx.orgId} AND "userId"=${doc.review.actorId} FOR SHARE`;
  const state = await approvalState(ctx, doc);
  if (!state || state.approved) return;
  if (state.decision === "Rejected")
    conflict("Draft rejected. Revise it before posting.");
  if (!state.soleOwner)
    conflict("Independent approval is required before posting this draft.");
  await audit(ctx, doc.id, "review.sole_owner", {
    fingerprint: doc.fingerprint,
  });
}

const matchInput = z.object({
  statementRef: z.string().trim().max(160).default(""),
  cashRef: z.string().trim().max(160).default(""),
  amount: z.string().regex(/^-?\d{1,28}(\.\d{1,2})?$/),
  revision: z.number().int().nonnegative(),
  reason: z.string().trim().max(500).default(""),
});
export async function reconcile(ctx: Context, id: string, body: unknown) {
  const input = matchInput.parse(body);
  await lock(ctx);
  const doc = await one(ctx, id);
  if (!doc.postedAt || !doc.entries.length)
    conflict("Select a posted cash transaction.");
  const bank = doc.entries.find((e) => e.account === "Bank");
  const cash = doc.entries.find((e) => e.account === "Cash");
  if ((bank && !input.statementRef) || (cash && !input.cashRef))
    conflict("Supply evidence for each account entry.");
  const expected = (bank ?? cash!).amount;
  if (!dec(input.amount).equals(expected)) {
    const reason = `Evidence amount ${input.amount} differs from posted amount ${expected.toFixed(2)}.`;
    await audit(ctx, id, "evidence.discrepancy", {
      reason,
      statementRef: input.statementRef,
      cashRef: input.cashRef,
    });
    return new AfterCommit(async () => {
      throw new Problem(409, reason);
    });
  }
  const data = {
    statementRef: bank ? input.statementRef : null,
    cashRef: cash ? input.cashRef : "",
    actorId: ctx.userId,
  };
  const before = doc.reconciliation;
  if (
    before &&
    before.statementRef === data.statementRef &&
    before.cashRef === data.cashRef
  )
    return before;
  if ((before?.revision ?? 0) !== input.revision)
    conflict("Match changed. Review the latest evidence.");
  if (before && !input.reason)
    conflict("Enter a reason to correct the evidence.");
  const after = await ctx.tx.cashMatch.upsert({
    where: { documentId: id },
    create: { ...data, orgId: ctx.orgId, documentId: id },
    update: { ...data, at: new Date(), revision: { increment: 1 } },
  });
  await audit(ctx, id, "evidence.matched", {
    before,
    after,
    reason: input.reason,
  });
  return after;
}
