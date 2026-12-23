import { Prisma } from "@prisma/client";
export const Decimal = Prisma.Decimal.clone({ precision: 48 });
export const dec = (v: Prisma.Decimal.Value) => new Decimal(v);
export const sum = (values: Prisma.Decimal.Value[]) =>
  values.reduce<Prisma.Decimal>((a, b) => a.plus(b), dec(0));
export function amounts(
  price: string,
  quantity: number,
  inclusive: boolean,
  rates: { name: string; rate: string }[],
) {
  const quoted = dec(price).times(quantity);
  const totalRate = sum(rates.map((r) => r.rate));
  const base = inclusive
    ? quoted.div(dec(1).plus(totalRate.div(100)))
    : quoted.toDecimalPlaces(2);
  const components = rates.map((r) => ({
    ...r,
    amount: base.times(r.rate).div(100).toFixed(2),
  }));
  const tax = sum(components.map((c) => c.amount));
  // For inclusive quotations, retain the agreed gross even at component half-paise boundaries.
  const taxable = inclusive
    ? quoted.toDecimalPlaces(2).minus(tax)
    : base.toDecimalPlaces(2);
  return {
    unitPrice: price,
    quantity,
    taxable: taxable.toFixed(2),
    tax: tax.toFixed(2),
    components: components.map((c) => ({ ...c, base: taxable.toFixed(2) })),
    amount: taxable.plus(tax).toFixed(2),
  };
}
