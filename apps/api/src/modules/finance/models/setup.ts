import { type Context, Problem, label } from "../../../domain";
import { audit, lock, conflict, json } from "./ledger";
import { date, profile, taxCode } from "./input";

export async function read({ tx, orgId }: Context) {
  return {
    profile: await tx.financeProfile.findUnique({ where: { orgId } }),
    codes: await tx.taxCode.findMany({
      where: { orgId },
      orderBy: { effective: "desc" },
    }),
  };
}

export async function save(
  ctx: Context,
  data: ReturnType<typeof profile.parse>,
) {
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
  if (
    ctx.role !== "Owner" &&
    (live || previous?.mode === "Live GST") &&
    (previous?.mode !== data.mode ||
      previous.series !== data.series ||
      previous.cutover.toISOString().slice(0, 10) !== data.cutover)
  )
    throw new Problem(
      403,
      "The Owner must confirm live activation, series and cutover changes.",
    );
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
}

export async function addCode(
  ctx: Context,
  input: ReturnType<typeof taxCode.parse>,
) {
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
}

export async function classify(
  ctx: Context,
  skuId: unknown,
  body: { classification: unknown },
) {
  await lock(ctx);
  const id = label.parse(skuId),
    classification = label.parse(body.classification);
  const result = await ctx.tx.sku.update({
    where: { orgId_id: { id, orgId: ctx.orgId } },
    data: { classification },
  });
  await audit(ctx, id, "sku.classified", { classification });
  return result;
}
