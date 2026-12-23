import { z } from "zod";
import type { CommerceConnection, CommerceScan, Prisma } from "@prisma/client";
import { db, Problem } from "../../../domain";
import { json } from "../../finance/models/ledger";
import { orderFindings } from "./comparison";
import { wooOrder } from "./woocommerce";
import { connection } from "./intake";

import { config, wooTransport, readInstallation } from "./woo-installation";
const product = z.object({
  id: z.number().int().positive(),
  sku: z.string().nullish(),
  type: z.string().optional(),
  manage_stock: z.union([z.boolean(), z.string()]),
  stock_quantity: z.number().int().nullable(),
  backorders: z.string().optional(),
  date_modified_gmt: z.string().nullish(),
});
export const productFacts = product.pick({
  sku: true,
  manage_stock: true,
  stock_quantity: true,
  backorders: true,
});
const identity = z.object({ id: z.number().int().positive() });
export async function queueScan(
  tx: Prisma.TransactionClient,
  orgId: string,
  id: string,
  manual: boolean,
) {
  const c = await connection(tx, id, orgId);
  if (!c.enabled || !readInstallation(c))
    throw new Problem(
      409,
      "Enable the connection and configure WooCommerce read access first.",
    );
  const last = await tx.commerceScan.findFirst({
    where: { connectionId: id },
    orderBy: { started: "desc" },
  });
  if (last && !last.finished) {
    if (manual && last.failure)
      await tx.commerceScan.update({
        where: { id: last.id },
        data: { due: new Date() },
      });
    return last;
  }
  if (
    !manual &&
    last?.finished &&
    Date.now() - last.finished.getTime() < 3600000
  )
    return last;
  return tx.commerceScan.create({ data: { connectionId: id } });
}

async function scanPage(
  c: CommerceConnection,
  run: CommerceScan,
  cfg: z.infer<typeof config>,
) {
  const parent = run.variationParents[0];
  const resource =
    run.phase === "variations"
      ? "products/" + parent + "/variations"
      : run.phase;
  const url = new URL(cfg.url);
  if (url.username || url.password || url.search || url.hash)
    throw new Error("Invalid installation URL");
  url.pathname = url.pathname.replace(/\/$/, "") + "/wp-json/wc/v3/" + resource;
  url.search = new URLSearchParams({
    orderby: "id",
    order: "asc",
    per_page: "50",
    page: String(run.page),
  }).toString();
  if (run.phase === "orders") {
    url.searchParams.set(
      "after",
      new Date(c.cutover.getTime() - 1000).toISOString(),
    );
    url.searchParams.set("before", run.started.toISOString());
    url.searchParams.set("dates_are_gmt", "true");
  }
  const response = await wooTransport.read(url, cfg);
  if (!response.ok)
    throw new Problem(502, "WooCommerce returned HTTP " + response.status);
  const data = z
    .array(identity.passthrough())
    .max(50)
    .parse(await response.json());
  const parents = [...run.variationParents];
  const rows: Prisma.CommerceObservationCreateManyInput[] = [];
  for (const item of data) {
    let facts;
    if (run.phase === "orders") {
      try {
        const { customerName, ...normalized } = wooOrder(item);
        if (normalized.createdAt && new Date(normalized.createdAt) < c.cutover)
          continue;
        facts = {
          order: normalized,
          modified: z.string().optional().parse(item.date_modified_gmt) ?? null,
        };
      } catch {
        facts = { invalid: true };
      }
    } else {
      const p = product.parse(item);
      if (p.type === "variable") {
        parents.push(p.id);
        continue;
      }
      facts = {
        ...productFacts.parse(p),
        modified: p.date_modified_gmt ?? null,
      };
    }
    rows.push({
      scanId: run.id,
      external: String(item.id),
      kind: run.phase === "orders" ? "order" : "stock",
      facts: json(facts),
    });
  }
  const pages = response.headers.get("x-wp-totalpages");
  const more =
    pages === null
      ? data.length === 50
      : run.page < z.coerce.number().int().nonnegative().parse(pages);
  let phase = run.phase;
  if (!more) {
    if (phase === "variations") parents.shift();
    phase =
      phase === "orders" ? "products" : parents.length ? "variations" : "done";
  }
  if (rows.length) {
    const previous = await db.commerceObservation.findMany({
      where: {
        kind: rows[0].kind,
        external: { in: rows.map((r) => r.external) },
        scan: { connectionId: c.id, finished: { not: null } },
      },
      distinct: ["external"],
      orderBy: [{ external: "asc" }, { observed: "desc" }],
    });
    const priorById = new Map(previous.map((o) => [o.external, o]));
    for (const row of rows) {
      const prior = priorById.get(row.external);
      const old = z.object({ modified: z.string() }).safeParse(prior?.facts);
      const next = z.object({ modified: z.string() }).safeParse(row.facts);
      if (
        prior &&
        old.success &&
        next.success &&
        old.data.modified > next.data.modified
      ) {
        row.facts = json(prior.facts);
        row.observed = prior.observed;
      }
    }
  }
  await db.$transaction(
    async (tx) => {
      const changed = await tx.commerceScan.updateMany({
        where: {
          id: run.id,
          phase: run.phase,
          page: run.page,
          due: run.due,
          variationParents: { equals: run.variationParents },
          connection: { enabled: true },
        },
        data: {
          phase,
          page: more ? run.page + 1 : 1,
          variationParents: parents,
          finished: phase === "done" ? new Date() : null,
          due: new Date(),
          failure: null,
        },
      });
      if (!changed.count) return;
      await tx.commerceObservation.createMany({
        data: rows,
        skipDuplicates: true,
      });
      if (phase === "done") {
        const observed = await tx.commerceObservation.findMany({
          where: { scanId: run.id, kind: "order" },
        });
        const findings = await orderFindings(
          tx,
          c.orgId,
          c.id,
          c.cutover,
          run.started,
          observed,
        );
        const grouped = new Map<string, string[]>();
        for (const f of findings) {
          const details = grouped.get(f.external) ?? [];
          details.push(f.detail);
          grouped.set(f.external, details);
        }
        await tx.commerceObservation.createMany({
          data: [...grouped].map(([external, facts]) => ({
            scanId: run.id,
            external,
            kind: "finding",
            facts,
          })),
        });
      }
    },
    { timeout: 30000 },
  );
}
export async function scanOnce() {
  const stores = await db.commerceConnection.findMany({
    where: { wooReadAccess: { not: null }, enabled: true, kind: "WooCommerce" },
  });
  for (const c of stores) {
    const cfg = readInstallation(c);
    if (!cfg) continue;
    const run = await db.$transaction((tx) =>
      queueScan(tx, c.orgId, c.id, false),
    );
    if (run.finished || run.due.getTime() > Date.now()) continue;
    try {
      await scanPage(c, run, cfg);
    } catch (error) {
      const failure =
        error instanceof Problem
          ? error.message
          : "Could not read the WooCommerce page. Check credentials, URL and response.";
      await db.$transaction(async (tx) => {
        const result = await tx.commerceScan.updateMany({
          where: { id: run.id, page: run.page, phase: run.phase, due: run.due },
          data: { failure, due: new Date(Date.now() + 60000) },
        });
        if (result.count)
          await tx.commerceObservation.create({
            data: {
              scanId: run.id,
              kind: "failure",
              external:
                run.phase + "/" + run.page + "/" + run.due.toISOString(),
              facts: failure,
            },
          });
      });
    }
  }
}
export function startWooScanner() {
  async function tick() {
    try {
      await scanOnce();
    } catch {
      console.error("WooCommerce comparison worker could not run.");
    }
    setTimeout(tick, 5000).unref();
  }
  void tick();
}
