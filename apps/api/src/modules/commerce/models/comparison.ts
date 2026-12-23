import type { CommerceObservation, Prisma } from "@prisma/client";
import type { Context } from "../../../domain";
import { source } from "./contract";

export function observedOrder(facts: Prisma.JsonValue) {
  if (
    facts &&
    typeof facts === "object" &&
    !Array.isArray(facts) &&
    "order" in facts
  )
    return source.safeParse(facts.order);
  return source.safeParse(facts);
}
export async function comparison({ tx, orgId }: Context, id: string) {
  const c = await tx.commerceConnection.findFirstOrThrow({
    where: { orgId, id, kind: "WooCommerce" },
  });
  const configured = Boolean(c.wooReadAccess);
  const where = { connectionId: id };
  const [latest, complete] = await Promise.all([
    tx.commerceScan.findFirst({ where, orderBy: { started: "desc" } }),
    tx.commerceScan.findFirst({
      where: { ...where, finished: { not: null } },
      orderBy: { started: "desc" },
      include: {
        observations: {
          where: { kind: "order" },
          orderBy: { external: "asc" },
        },
      },
    }),
  ]);
  const findings = complete
    ? await orderFindings(
        tx,
        orgId,
        id,
        c.cutover,
        complete.started,
        complete.observations,
      )
    : [];
  const history = await tx.commerceScan.findMany({
    where: { ...where, finished: { not: null } },
    take: 10,
    orderBy: { started: "desc" },
    select: {
      finished: true,
      observations: {
        where: { kind: { in: ["finding", "failure"] } },
        select: { kind: true, external: true, facts: true, observed: true },
      },
    },
  });

  return {
    configured,
    from: c.cutover,
    through: complete?.started,
    lastSuccess: complete?.finished,
    phase: latest?.phase,
    history,
    page: latest?.page,
    failure: latest?.failure,
    findings,
  };
}

export async function orderFindings(
  tx: Prisma.TransactionClient,
  orgId: string,
  id: string,
  from: Date,
  through: Date,
  observations: CommerceObservation[],
) {
  const findings: {
    external: string;
    detail: string;
    intakeId?: string;
    draftId?: string;
  }[] = [];
  const orders = await tx.commerceOrder.findMany({
    where: { orgId, connectionId: id },
    include: { draft: { include: { lines: true } } },
  });
  const byId = new Map(orders.map((o) => [o.external, o]));
  for (const observation of observations) {
    const order = byId.get(observation.external);
    const add = (detail: string) =>
      findings.push({
        external: observation.external,
        detail,
        intakeId: order?.id,
        draftId: order?.draftId ?? undefined,
      });
    if (!order) {
      add("Missing delivery");
      continue;
    }
    const current = observedOrder(observation.facts);
    if (!current.success) {
      add("Unsupported store order");
      continue;
    }
    if (!order.draft) {
      add(order.reason || order.status);
      continue;
    }
    if (order.conflict) add(order.reason || "Delivery requires review");
    const original = source.safeParse(order.snapshot);
    const now = current.data;
    if (original.success) {
      for (const key of [
        "state",
        "currency",
        "customer",
        "total",
        "shipping",
        "tax",
        "discount",
        "basis",
        "paid",
      ] as const)
        if (original.data[key] !== now[key])
          add(key + " changed from " + original.data[key] + " to " + now[key]);
    }
    const erp = new Map(order.draft.lines.map((l) => [l.externalLineId, l]));
    for (const line of now.lines) {
      const native = erp.get(line.id);
      if (!native) {
        add("Line " + line.id + " added in store");
        continue;
      }
      erp.delete(line.id);
      const remaining = native.ordered - native.cancelled;
      const expected = now.state === "cancelled" ? 0 : line.quantity;
      if (expected !== remaining)
        add(
          "Line " +
            line.id +
            " · " +
            line.sku +
            " · store " +
            expected +
            " · ERP " +
            remaining,
        );
      if (!native.price.equals(line.price))
        add(
          "Line " +
            line.id +
            " · store price " +
            line.price +
            " · ERP " +
            native.price,
        );
      const before = original.data?.lines.find((l) => l.id === line.id);
      if (before && before.sku !== line.sku)
        add(
          "Line " +
            line.id +
            " · SKU changed from " +
            before.sku +
            " to " +
            line.sku,
        );
    }
    for (const line of erp.values())
      add("Line " + line.externalLineId + " removed from store");
  }
  const seen = new Set(observations.map((o) => o.external));
  for (const o of orders) {
    const created = o.created ? Date.parse(o.created) : NaN;
    if (
      created >= from.getTime() &&
      created < through.getTime() &&
      !seen.has(o.external)
    )
      findings.push({
        external: o.external,
        detail: "Absent from the store scan",
        intakeId: o.id,
        draftId: o.draftId ?? undefined,
      });
  }
  return findings;
}
