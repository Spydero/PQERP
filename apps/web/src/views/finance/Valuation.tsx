import styles from "./Valuation.module.css";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { api, useRead, type Org } from "../../lib/api";

type Values = {
  inventory: string;
  cogs: string;
  netSales: string;
  grossProfit: string;
  loss: string;
};
const labels: Record<keyof Values, string> = {
  inventory: "Inventory at cost",
  cogs: "COGS",
  netSales: "Recognised net sales excluding tax",
  grossProfit: "Gross profit",
  loss: "Stock loss and other issues",
};
type Link = "Receipt" | "Issue" | "Transfer" | "Finance" | "Entry";
type Row = Values & {
  id: string;
  date: string;
  at: string;
  reference: string;
  sourceId: string;
  link: Link;
  kind: string;
  sku: string;
  skuId?: string;
  unit: string;
  quantity: number;
  origin?: string;
  warehouse: string;
  invoiceId?: string;
  unitCost?: string;
  difference?: string;
};
type Report = {
  through: string;
  evidenceAt: string;
  currency: string;
  version: string;
  previousClose: string | null;
  adjustmentDate: string | null;
  reliableCost: boolean;
  completeRevenue: boolean;
  close: { closedBy: string; closedAt: string; through: string } | null;
  newSources: string[];
  results: (Values & {
    method: string;
    items: (Values & { sku: string; unit: string; quantity: number })[];
    rows: Row[];
    period: Values;
    forwarded: Values | null;
    closedChanges: (Values & {
      movementId: string;
      reference: string;
      effective: string;
      sourceId: string;
      link: Link;
    })[];
  })[];
  notices: { sourceId: string; message: string; blocking: boolean }[];
  adjustments: {
    sourceId: string;
    reference: string;
    portion: string;
    receiptId: string;
    quantity: number;
    delta: string;
    date: string;
    at: string;
  }[];
};
export function Valuation({
  org,
  canClose,
  canViewStock,
  openSource,
}: {
  org: Org;
  canClose: boolean;
  canViewStock: boolean;
  openSource: (
    link: Link,
    id: string,
    skuId?: string,
    warehouse?: string,
  ) => void;
}) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: org.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [through, setThrough] = useState(today);
  const [cutoff, setCutoff] = useState("");
  const params = new URLSearchParams({ through });
  if (cutoff) params.set("evidenceAt", new Date(cutoff).toISOString());
  const report = useRead<Report>(
    "finance/valuation?" + params,
    org.id,
    !!through,
  );
  const data = report.data;
  const [portion, selectPortion] = useState("");
  const impactParams = new URLSearchParams({
    through,
    evidenceAt: data?.evidenceAt ?? "",
  });
  const impact = useRead<
    {
      method: string;
      inventory: string;
      cogs: string;
      loss: string;
      rows: {
        sourceId: string;
        reference: string;
        date: string;
        kind: string;
        inventory: string;
        cogs: string;
        loss: string;
      }[];
    }[]
  >(
    "finance/valuation/portions/" + portion + "?" + impactParams,
    org.id,
    !!data && data.adjustments.some((a) => a.portion === portion),
  );
  const download = useMutation({
    mutationFn: async (r: Report) => {
      const p = new URLSearchParams({
        through: r.through,
        evidenceAt: r.evidenceAt,
      });
      const result = await api("finance/valuation/export?" + p, org.id);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(result, null, 2)], {
          type: "application/json",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "valuation-" + r.through + ".json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });
  const close = useMutation({
    mutationFn: (r: Report) =>
      api("finance/valuation/close", org.id, "POST", {
        through: r.through,
        evidenceAt: r.evidenceAt,
        version: r.version,
      }),
    onSuccess: () => report.refetch(),
  });
  const source = (kind: Link, id: string, name = id) => {
    const row = data?.results[0].rows.find((r) => r.sourceId === id);
    if (kind !== "Finance" && !canViewStock) return <code>{name}</code>;
    return (
      <button
        className="link"
        onClick={() => openSource(kind, id, row?.skuId, row?.warehouse)}
      >
        {name}
      </button>
    );
  };
  return (
    <section className={`panel ${styles.report}`}>
      <div className={styles.title}>
        <h1>Inventory at cost</h1>
        {data && (
          <button
            className="secondary"
            disabled={download.isPending}
            onClick={() => download.mutate(data)}
          >
            Export report
          </button>
        )}
      </div>
      {download.error && <p role="alert">{download.error.message}</p>}
      <div className={styles.filters}>
        <label>
          Report through
          <input
            type="date"
            max={today}
            value={through}
            onChange={(e) => setThrough(e.target.value)}
          />
        </label>
        <label>
          Evidence through (local time)
          <input
            type="datetime-local"
            step="0.001"
            value={cutoff}
            onChange={(e) => setCutoff(e.target.value)}
          />
        </label>
        <button
          className="secondary"
          disabled={!through || report.isFetching}
          onClick={() => report.refetch()}
        >
          Refresh preview
        </button>
      </div>
      {report.error && (
        <p role="alert">
          Couldn’t load the valuation preview. {report.error.message} Use
          Refresh preview to try again.
        </p>
      )}
      {report.isLoading && <p>Calculating valuation…</p>}
      {data && (
        <>
          <p className={styles.metadata}>
            {data.currency} · Through {data.through} · Evidence through{" "}
            <time dateTime={data.evidenceAt} title={data.evidenceAt}>
              {new Intl.DateTimeFormat(undefined, {
                year: "numeric",
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
                timeZoneName: "short",
              }).format(new Date(data.evidenceAt))}
            </time>
          </p>
          <p>
            Company-wide management valuation. Sales use dispatched invoice
            lines. Income and expenses cover posted history through the report
            date.
          </p>
          {(!data.reliableCost || !data.completeRevenue) && (
            <p role="alert">
              Partial totals.{" "}
              {data.reliableCost ? "" : "Cost evidence needs resolution. "}
              {data.completeRevenue
                ? ""
                : "Some dispatches lack matched revenue."}{" "}
              Review the affected records below.
            </p>
          )}
          <div className={styles.tableScroll}>
            <table className={styles.comparison}>
              <thead>
                <tr>
                  <th>Measure</th>
                  {data.results.map((r) => (
                    <th key={r.method}>{r.method}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(Object.keys(labels) as (keyof Values)[]).map((k) => (
                  <tr key={k}>
                    <th>{labels[k]}</th>
                    {data.results.map((r) => (
                      <td key={r.method}>{r[k]}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details>
            <summary>Valuation by SKU</summary>
            <div className={styles.tableScroll}>
              <table>
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Method</th>
                    <th>Quantity</th>
                    <th>Inventory at cost</th>
                    <th>COGS</th>
                    <th>Net sales</th>
                    <th>Gross profit</th>
                  </tr>
                </thead>
                <tbody>
                  {data.results.flatMap((r) =>
                    r.items.map((i) => (
                      <tr key={r.method + i.sku + i.unit}>
                        <th>{i.sku}</th>
                        <td>{r.method}</td>
                        <td>
                          {i.quantity} {i.unit}
                        </td>
                        <td>{i.inventory}</td>
                        <td>{i.cogs}</td>
                        <td>{i.netSales}</td>
                        <td>{i.grossProfit}</td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </div>
          </details>
          {data.previousClose && (
            <>
              <h2>Since the {data.previousClose} close</h2>
              <div className={styles.tableScroll}>
                <table>
                  <thead>
                    <tr>
                      <th>Measure</th>
                      <th>Method</th>
                      <th>Period change</th>
                      <th>Adjustment dated {data.adjustmentDate}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.results.flatMap((r) =>
                      (Object.keys(labels) as (keyof Values)[]).map((k) => (
                        <tr key={r.method + k}>
                          <th>{labels[k]}</th>
                          <td>{r.method}</td>
                          <td>{r.period[k]}</td>
                          <td>{r.forwarded?.[k]}</td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>
              {data.results.map(
                (r) =>
                  r.closedChanges.length > 0 && (
                    <details key={r.method}>
                      <summary>{r.method} changes to signed entries</summary>
                      <ul>
                        {r.closedChanges.map((c) => (
                          <li key={c.movementId}>
                            {c.effective} ·{" "}
                            {source(c.link, c.sourceId, c.reference)} ·
                            Inventory {c.inventory} · COGS {c.cogs} · Loss{" "}
                            {c.loss} · Net sales {c.netSales}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ),
              )}
              {data.newSources.length > 0 && (
                <p>
                  Sources for changes to closed entries ·{" "}
                  {data.newSources.join(", ")}
                </p>
              )}
            </>
          )}
          <section className={styles.section}>
            <h2>Finance close preview</h2>
            {data.notices.length ? (
              <ul>
                {data.notices.map((n) => (
                  <li key={n.sourceId + n.message}>
                    <strong>{n.blocking ? "Close blocked" : "Review"}</strong> ·{" "}
                    {n.message} · {n.sourceId}
                  </li>
                ))}
              </ul>
            ) : (
              <p>All costs resolved.</p>
            )}
            {data.close ? (
              <p>
                Signed through {data.close.through} by {data.close.closedBy} at{" "}
                {data.close.closedAt}
              </p>
            ) : (
              canClose && (
                <button
                  disabled={
                    close.isPending ||
                    report.isFetching ||
                    data.notices.some((n) => n.blocking)
                  }
                  onClick={() => close.mutate(data)}
                >
                  Close valuation through {data.through}
                </button>
              )
            )}
            {close.error && <p role="alert">{close.error.message}</p>}
          </section>
          <section className={styles.section}>
            <h2>Supplier cost evidence</h2>
            {data.adjustments.length ? (
              <div className={styles.tableScroll}>
                <table>
                  <thead>
                    <tr>
                      <th>Document</th>
                      <th>Receipt</th>
                      <th>Matched units</th>
                      <th>Cost difference</th>
                      <th>Effective</th>
                      <th>Posted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.adjustments.map((a) => (
                      <tr key={a.portion}>
                        <td>{source("Finance", a.sourceId, a.reference)}</td>
                        <td>{source("Receipt", a.receiptId)}</td>
                        <td>{a.quantity}</td>
                        <td>
                          <button onClick={() => selectPortion(a.portion)}>
                            Trace {a.delta}
                          </button>
                        </td>
                        <td>{a.date}</td>
                        <td>{a.at}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>No matched supplier adjustments.</p>
            )}
            {impact.error && <p role="alert">{impact.error.message}</p>}
            {impact.data?.map((r) => (
              <details open key={r.method}>
                <summary>{r.method} cost allocation</summary>
                <p>
                  Inventory {r.inventory} · COGS {r.cogs} · Loss {r.loss}
                </p>
                <ul>
                  {r.rows.map((row) => (
                    <li key={row.sourceId + row.kind}>
                      {row.date} · {row.kind} · {row.reference} · Inventory{" "}
                      {row.inventory} · COGS {row.cogs} · Loss {row.loss}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </section>
          <section className={styles.section}>
            <h2>Transaction detail</h2>
            {data.results.map((r) => (
              <details key={r.method}>
                <summary>{r.method} source transactions</summary>
                <div className={styles.tableScroll}>
                  <table>
                    <thead>
                      <tr>
                        <th>Source</th>
                        <th>Effective / posted</th>
                        <th>Warehouse</th>
                        <th>SKU</th>
                        <th>Quantity</th>
                        <th>Inventory change</th>
                        <th>COGS</th>
                        <th>Loss</th>
                        <th>Net sales</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.rows.map((row) => (
                        <tr key={row.id}>
                          <td>
                            {row.kind}{" "}
                            {source(row.link, row.sourceId, row.reference)}{" "}
                            {row.invoiceId &&
                              source("Finance", row.invoiceId, "Invoice")}
                            <small>{row.id}</small>
                          </td>
                          <td>
                            {row.date}
                            <small>{row.at}</small>
                          </td>
                          <td>
                            {org.warehouses.find((w) => w.id === row.warehouse)
                              ?.name ?? row.warehouse}
                          </td>
                          <td>{row.sku}</td>
                          <td>
                            {row.quantity} {row.unit}
                          </td>
                          <td>{row.inventory}</td>
                          <td>{row.cogs}</td>
                          <td>{row.loss}</td>
                          <td>{row.netSales}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            ))}
          </section>
        </>
      )}
    </section>
  );
}
