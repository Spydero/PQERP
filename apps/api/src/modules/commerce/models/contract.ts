import { z } from "zod";
import { label } from "../../../domain";
import { draft } from "../../inventory/models/receipts";
import { dec } from "../../finance/models/tax";

const money = z
  .string()
  .regex(/^\d{1,28}(\.\d{1,12})?$/)
  .transform((v) => dec(v).toFixed());
export const instant = z.iso
  .datetime({ offset: true })
  .refine((v) => !/\.\d{4,}/.test(v), "Use millisecond precision or coarser.");
export const source = z.strictObject({
  version: z.literal("1"),
  orderId: label,
  createdAt: z.string().max(80).nullable().optional(),
  customer: z.string().max(160),
  customerName: z.string().max(160).optional(),
  currency: label,
  state: z.enum(["open", "changed", "cancelled", "fulfilled"]),
  paid: z.boolean(),
  basis: z.enum(["Inclusive", "Exclusive"]),
  shipping: money,
  tax: money,
  discount: money,
  total: money,
  lines: z
    .array(
      z.strictObject({
        id: label,
        location: z.string().max(160),
        sku: z.string().max(160),
        unit: label,
        quantity: draft.shape.quantity,
        price: money,
      }),
    )
    .max(500),
});
export type Source = z.infer<typeof source>;
