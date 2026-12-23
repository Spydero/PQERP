import { z } from "zod";
export const filters = z
  .object({
    skuId: z.string().optional(),
    warehouseId: z.string().optional(),
    store: z.string().optional(),
    party: z.string().optional(),
    reference: z.string().optional(),
    status: z.string().optional(),
    type: z.string().optional(),
    account: z.string().optional(),
    method: z.string().optional(),
    evidenceAt: z.iso.datetime({ offset: true }).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    search: z.string().optional(),
    cohort: z.enum(["Complete", "Split", "Eligible", "Excluded"]).optional(),
    point: z.iso.date().optional(),
    metric: z.enum(["inflow", "outflow", "Cash", "Bank"]).optional(),
  })
  .refine(
    (f) => !f.from || !f.to || f.from <= f.to,
    "Start date follows end date.",
  );
export type Filters = z.infer<typeof filters>;
export type Cells = Record<string, string | number | null>;
export type Source = {
  kind: string;
  id: string;
  label?: string;
  skuId?: string;
  warehouseId?: string;
};
export type Row = { cells: Cells; sources: Source[]; evidence?: unknown };
export const day = (d: Date) => d.toISOString().slice(0, 10);
export const includes = (text: string | null, term?: string) =>
  !term || (text ?? "").toLowerCase().includes(term.toLowerCase());
export const inPeriod = (date: string, f: Filters) =>
  (!f.from || date >= f.from) && (!f.to || date <= f.to);
export function searched(rows: Row[], f: Filters) {
  return rows.filter(
    (r) =>
      !f.search ||
      Object.values(r.cells).some((v) => includes(String(v ?? ""), f.search)),
  );
}
