import { z } from "zod";
import { label } from "../../../domain";
import { draft } from "../../inventory/models/receipts";

export const basis = z.enum(["Inclusive", "Exclusive"]);
const day = z.iso.date();
const account = z.enum(["Cash", "Bank"]);
const amount = z.string().regex(/^\d{1,16}(\.\d{1,2})?$/);
const rate = z.string().regex(/^\d{1,2}(\.\d{1,4})?$/);
const state = z.string().regex(/^\d{2}$/);
export const address = z.object({
  legalName: label,
  address: label,
  city: label,
  pin: z.string().regex(/^\d{6}$/),
});
export const buyer = address.extend({
  gstin: z.string().regex(/^[0-9]{2}[A-Z0-9]{13}$/),
  state,
});
export const registration = z.object({
  registration: label,
  state,
  address: address.optional(),
  unionTerritory: z.boolean().default(false),
});
export const profile = z.object({
  registrations: z
    .array(registration)
    .min(1)
    .refine(
      (rows) => new Set(rows.map((r) => r.registration)).size === rows.length,
    ),
  supplyTypes: z.array(z.enum(["Domestic goods"])).length(1),
  irp: z.enum(["Unconfirmed", "Required", "Not applicable"]),
  mode: z.enum(["Verification GST", "Verification tax disabled", "Live GST"]),
  approvalReference: z.string().trim().max(160).optional(),
  series: z.string().regex(/^[A-Z0-9-]{1,10}$/),
  cutover: day,
  basis,
  rounding: z.enum(["Paise", "Whole rupee"]),
});
export const taxCode = z
  .object({
    registration: label,
    classification: label,
    code: label,
    treatment: z.enum(["Taxable", "Exempt", "Zero-rated"]),
    effective: day,
    rate,
    cess: rate.default("0"),
  })
  .refine(
    (c) => c.treatment === "Taxable" || (+c.rate === 0 && +c.cess === 0),
    "Exempt and zero-rated codes require zero rates.",
  );
const common = { requestId: z.uuid(), effective: day, reference: label };
const qty = draft.shape.quantity;
const money = draft.shape.cost;
export const invoice = z.object({
  ...common,
  kind: z.literal("Invoice"),
  orderId: label,
  buyer: buyer.optional(),
  basis: basis.optional(),
  registration: label.optional(),
  place: state.optional(),
  customerTreatment: z.enum(["Domestic", "Unsupported"]).optional(),
  lines: z
    .array(
      z.object({
        lineId: label,
        quantity: qty,
        override: label.optional(),
        reason: label.optional(),
      }),
    )
    .min(1)
    .max(50),
});
const recoverability = z.enum(["Recoverable", "Non-recoverable", "Unresolved"]);
const supplierTax = z.object({ name: label, amount, recoverability });
const billLine = z.object({
  receiptId: label,
  quantity: qty,
  unitPrice: money,
  discount: amount.default("0"),
  freight: amount.default("0"),
  tax: amount.default("0"),
  taxName: label.default("Supplier tax"),
  components: z.array(supplierTax).max(12).optional(),
  recoverability: z
    .enum(["Recoverable", "Non-recoverable", "Unresolved"])
    .default("Unresolved"),
});
const bill = z.object({
  ...common,
  kind: z.literal("Bill"),
  supplierId: label,
  lines: z.array(billLine).min(1).max(100),
  sharedFreight: amount.optional(),
  allocationBasis: label.optional(),
  supplierTotal: amount,
  roundOff: z
    .string()
    .regex(/^-?0(\.\d{1,2})?$/)
    .default("0"),
});
const credit = z.object({
  ...common,
  kind: z.literal("Credit"),
  sourceId: label,
  portionId: label,
  amount,
  costCredit: amount.optional(),
  quantity: z.number().int().nonnegative().default(0),
  reason: label,
  category: z.enum(["Price allowance", "Goods return", "Correction"]),
  returnId: label.optional(),
});
const settlement = z.object({
  ...common,
  kind: z.enum(["Customer receipt", "Supplier payment"]),
  account,
  allocations: z
    .array(z.object({ sourceId: label, amount }))
    .min(1)
    .max(100),
});
const refund = z.object({
  ...common,
  kind: z.literal("Refund"),
  account,
  sourceId: label,
  amount,
});
const cash = z.object({
  ...common,
  kind: z.enum(["Opening", "Expense", "Transfer"]),
  account,
  amount,
});
const archived = z.object({
  ...common,
  kind: z.literal("External invoice"),
  issuer: label,
  orderId: label,
  shipmentId: label,
  amount,
});
export const document = z.discriminatedUnion("kind", [
  invoice,
  bill,
  credit,
  settlement,
  refund,
  cash,
  archived,
]);
export type Input = z.infer<typeof document>;
export type Invoice = z.infer<typeof invoice>;
export const date = (value: string) => new Date(value + "T00:00:00Z");
