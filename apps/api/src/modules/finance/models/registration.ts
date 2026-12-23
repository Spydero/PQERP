import QRCode from "qrcode";
import { z } from "zod";
import { AfterCommit, db, type Context, Problem } from "../../../domain";
import { audit, conflict, json, lock, one } from "./ledger";
import type { calculateInvoice } from "./invoices";
import { dec, sum } from "./tax";

type Snapshot = Awaited<ReturnType<typeof calculateInvoice>>["snapshot"];
// Monetary values here come exclusively from the frozen invoice, including rounding.
export function registrationPayload(s: Snapshot, number: string) {
  const seller = s.registration,
    buyer = s.buyer;
  const party = (a: {
    legalName: string;
    address: string;
    city: string;
    pin: string;
  }) => ({
    LglNm: a.legalName,
    Addr1: a.address,
    Loc: a.city,
    Pin: Number(a.pin),
  });
  const decimal = (v: string) => {
    const n = Number(v);
    if (!dec(n).eq(v))
      conflict("Amount exceeds exact registration payload precision.");
    return n;
  };
  return {
    Version: "1.1",
    TranDtls: { TaxSch: "GST", SupTyp: "B2B", RegRev: "N" },
    DocDtls: {
      Typ: "INV",
      No: number,
      Dt: s.effective.split("-").reverse().join("/"),
    },
    SellerDtls: {
      Gstin: seller?.registration,
      LglNm: s.seller,
      ...(seller?.address ? party(seller.address) : {}),
      Stcd: seller?.state,
    },
    BuyerDtls: {
      Gstin: buyer?.gstin,
      LglNm: s.customer,
      ...(buyer ? party(buyer) : {}),
      Stcd: buyer?.state,
      Pos: s.place,
    },
    ItemList: s.lines.map((l, i) => {
      const component = (name: string) =>
        decimal(l.components.find((c) => c.name === name)?.amount ?? "0");
      return {
        SlNo: String(i + 1),
        PrdDesc: l.description,
        IsServc: "N",
        HsnCd: l.classification,
        Qty: l.quantity,
        Unit: "NOS",
        UnitPrice:
          s.basis === "Inclusive"
            ? decimal(dec(l.taxable).div(l.quantity).toFixed(4))
            : decimal(l.unitPrice),
        TotAmt: decimal(l.taxable),
        Discount: 0,
        AssAmt: decimal(l.taxable),
        GstRt: sum(
          l.components.filter((c) => c.name !== "Cess").map((c) => c.rate),
        ).toNumber(),
        CgstAmt: component("CGST"),
        SgstAmt: component("SGST") + component("UTGST"),
        IgstAmt: component("IGST"),
        CesRt: Number(l.components.find((c) => c.name === "Cess")?.rate ?? 0),
        CesAmt: component("Cess"),
        TotItemVal: decimal(l.amount),
      };
    }),
    ValDtls: {
      AssVal: decimal(s.taxable),
      CgstVal: decimal(s.componentTotals.CGST ?? "0"),
      SgstVal: decimal(
        s.componentTotals.SGST ?? s.componentTotals.UTGST ?? "0",
      ),
      IgstVal: decimal(s.componentTotals.IGST ?? "0"),
      CesVal: decimal(s.componentTotals.Cess ?? "0"),
      RndOffAmt: decimal(s.roundOff),
      TotInvVal: decimal(s.amountDue),
    },
  };
}
const result = z
  .object({
    Irn: z.string().regex(/^[0-9a-f]{64}$/i),
    SignedInvoice: z.string().min(1),
    SignedQRCode: z.string().min(1),
    AckNo: z.union([z.number(), z.string()]),
    AckDt: z.string(),
    Status: z.enum(["ACT", "CNL"]),
  })
  .passthrough();
// Restrict each provider credential to its configured verification organisation and GSTIN.
export async function register(ctx: Context, id: string, lookup?: string) {
  await lock(ctx);
  const doc = await one(ctx, id);
  const live =
    (doc.snapshot as { environment?: string }).environment === "Live";
  const environment = live ? "Live" : "Sandbox";
  const registered = !!doc.irn;
  if (registered && !lookup) return doc;
  if (registered && lookup !== doc.irn)
    conflict("Use the original IRN for this registered invoice.");
  if (
    !doc.postedAt ||
    !doc.registrationPayload ||
    !doc.registrationState ||
    doc.resolvedAt
  )
    conflict("Select an issued registration-required invoice.");
  if (!lookup && doc.registrationState !== "Awaiting submission")
    conflict(
      "Reconcile the existing registration by IRN before another submission.",
    );
  const payload = doc.registrationPayload as ReturnType<
    typeof registrationPayload
  >;
  const gstin = payload.SellerDtls.Gstin!;
  const prefix = live ? "PQERP_IRP_LIVE_" : "PQERP_IRP_SANDBOX_";
  const token = process.env[prefix + "TOKEN"];
  if (
    !token ||
    process.env[prefix + "ORG"] !== ctx.orgId ||
    process.env[prefix + "GSTIN"]?.split(",").includes(gstin) !== true ||
    (live && process.env.PQERP_LIVE_INVOICE_ORG !== ctx.orgId)
  )
    conflict(
      "Configure authorised " +
        environment +
        " access for this organisation and GSTIN.",
    );
  if (!registered)
    await ctx.tx.financeDocument.update({
      where: { id },
      data: { registrationState: "Reconciliation required" },
    });
  await audit(ctx, id, lookup ? "irp.lookup" : "irp.submission.started", {
    environment,
    number: doc.number,
  });
  const { orgId, userId, role } = ctx;
  return new AfterCommit(async () => {
    // Committing the uncertain state before the call also covers process loss after the provider accepts it.
    const response = await fetch(
      (live ? "https://api.clear.in" : "https://api-sandbox.clear.in") +
        "/einv/v1/govt/api/Invoice/" +
        (lookup ? "irn/" + lookup : ""),
      {
        method: lookup ? "GET" : "POST",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        headers: {
          "Content-Type": "application/json",
          "x-cleartax-auth-token": token,
          "x-cleartax-product": "EInvoice",
          gstin,
        },
        body: lookup ? undefined : JSON.stringify(payload),
      },
    ).catch(() => {
      throw new Problem(
        502,
        environment + " response uncertain. Reconcile by IRN.",
      );
    });
    if (!response.ok)
      throw new Problem(
        502,
        environment +
          " registration requires reconciliation. Provider HTTP " +
          response.status,
      );
    const parsed = result.safeParse(await response.json());
    if (!parsed.success)
      conflict("Unconfirmed provider response. Reconcile by IRN.");
    const record = parsed.data;
    const qr = JSON.parse(
      Buffer.from(record.SignedQRCode.split(".")[1], "base64url").toString(),
    );
    const identity = JSON.parse(qr.data);
    if (
      identity.SellerGstin !== gstin ||
      identity.BuyerGstin !== payload.BuyerDtls.Gstin ||
      identity.DocNo !== doc.number ||
      identity.DocDt !== payload.DocDtls.Dt ||
      identity.Irn !== record.Irn ||
      !dec(identity.TotInvVal).eq(doc.amount) ||
      (lookup && lookup !== record.Irn)
    )
      conflict("Provider result does not match the issued invoice.");
    return db.$transaction(async (tx) => {
      const context = { tx, orgId, userId, role };
      await lock(context);
      const current = await one(context, id);
      if (
        record.Status === "CNL" &&
        !(await cancelledRegistration(context, id))
      ) {
        await audit(context, id, "irp.cancellation.confirmed", {
          irn: record.Irn,
          status: record.Status,
          ack: record.AckNo,
          environment,
        });
      }
      if (current.irn === record.Irn) return current;
      await tx.financeDocument.update({
        where: { id },
        data: {
          irn: record.Irn,
          registrationResponse: json({
            ...record,
            qrImage: await QRCode.toDataURL(record.SignedQRCode, {
              errorCorrectionLevel: "L",
              width: 320,
            }),
          }),
          registrationState: environment + " registered",
        },
      });
      await audit(
        context,
        id,
        "irp." + environment.toLowerCase() + ".registered",
        {
          irn: record.Irn,
          ack: record.AckNo,
        },
      );
      return one(context, id);
    });
  });
}

export async function confirmAbsent(
  ctx: Context,
  id: string,
  reference: string,
) {
  await lock(ctx);
  const doc = await one(ctx, id);
  if (doc.registrationState !== "Reconciliation required" || doc.irn)
    conflict("Only an uncertain registration can be reconciled this way.");
  await ctx.tx.financeDocument.update({
    where: { id },
    data: { registrationState: "Awaiting submission" },
  });
  await audit(ctx, id, "irp.absence.confirmed", {
    providerConfirmation: reference,
    number: doc.number,
  });
  return one(ctx, id);
}

export async function cancelledRegistration(ctx: Context, id: string) {
  return !!(await ctx.tx.audit.findFirst({
    where: {
      orgId: ctx.orgId,
      target: id,
      action: "finance.irp.cancellation.confirmed",
    },
    select: { id: true },
  }));
}
