import { z } from "zod";
import { dec } from "../../finance/models/tax";
import { source } from "./contract";

const id = z.number().int().positive();
const amount = z.string().regex(/^\d{1,28}(\.\d{1,12})?$/);
const order = z.object({
  id, customer_id: z.number().int().nonnegative(), status: z.string(), currency: z.string(),
  billing: z.object({first_name:z.string().optional(), last_name:z.string().optional()}).optional(),
  date_created_gmt: z.string().nullish(), date_paid_gmt: z.string().nullish(),
  shipping_total: amount, discount_total: amount, total_tax: amount, total: amount,
  fee_lines: z.array(z.unknown()).optional(), refunds: z.array(z.unknown()).optional(),
  line_items: z.array(z.object({
    id, sku: z.string().nullish(), quantity: id, subtotal: amount,
  })).max(500),
});

export function wooOrder(body: unknown) {
  const o = order.parse(body);
  let state = ({ processing: "open", pending: "open", "on-hold": "open",
    completed: "fulfilled", cancelled: "cancelled", refunded: "cancelled" } as Record<string,string>)[o.status] ?? "changed";
  if (o.fee_lines?.length || o.refunds?.length) state = "changed";
  const lines = o.line_items.map(line => {
    const unitPrice = dec(line.subtotal).div(line.quantity);
    if (unitPrice.decimalPlaces() > 12) state = "changed";
    return { id: String(line.id), sku: line.sku ?? "", location: "Main", unit: "each",
      quantity: line.quantity, price: unitPrice.toDecimalPlaces(12).toFixed() };
  });
  return source.parse({ version: "1", orderId: String(o.id), state, lines,
    createdAt: o.date_created_gmt ? o.date_created_gmt + "Z" : null,
    customerName: o.customer_id ? [o.billing?.first_name, o.billing?.last_name].filter(Boolean).join(" ").trim().slice(0,160) || undefined : undefined,
    customer: o.customer_id ? "woo-" + o.customer_id : "", currency: o.currency,
    paid: Boolean(o.date_paid_gmt), basis: "Exclusive", shipping: o.shipping_total,
    discount: o.discount_total, tax: o.total_tax, total: o.total });
}
