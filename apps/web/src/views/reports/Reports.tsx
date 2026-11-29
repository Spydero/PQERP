import { useRef, useState } from "react";
import { Icon } from "../workspace/Icon";
import { api, useRead, useWrite, type Org, type Sku } from "../../lib/api";

const catalog = [
  ["position", "Stock position", "inventory", "warehouseId skuId"],
  ["commerce-demand", "Commerce demand and availability", "sales", "store warehouseId skuId"],
  ["commerce-stock", "Store stock comparison", "inventory", "store warehouseId skuId"],
  ["commerce-amounts", "Commerce sales and payments", "finance", "store"],
  ["below-minimum", "Below minimum", "inventory", "warehouseId skuId"],
  [
    "movements",
    "Stock movement",
    "inventory",
    "warehouseId skuId from to type reference",
  ],
  [
    "fulfilment",
    "Sales fulfilment",
    "sales",
    "warehouseId skuId party reference status",
  ],
  [
    "needs-stock",
    "Needs stock",
    "sales",
    "warehouseId skuId party reference status",
  ],
  [
    "incoming",
    "Incoming stock",
    "purchasing",
    "warehouseId skuId party reference status",
  ],
  [
    "first-dispatch",
    "Orders shipped complete on first dispatch",
    "sales",
    "warehouseId party from to",
  ],
  ["cash", "Cash and Bank", "finance", "from to account type reference"],
  ["outstanding", "Outstanding balances", "finance", "to party reference type"],
  ["reconciliation", "Cash reconciliation", "finance", "status reference"],
  [
    "margin",
    "Company-wide valuation and margin",
    "finance",
    "from to evidenceAt method skuId",
  ],
];
const labels: Record<string, string> = {
  storePayment: "Store payment",
  paymentEvidence: "Payment evidence",
  storeQuantity: "Store quantity",
  awaitingStock: "Awaiting stock",
  sellable: "ERP sellable",
  difference: "Store minus ERP",
  observed: "Observed at",
  warehouseId: "Warehouse",
  skuId: "SKU",
  sku: "SKU",
  from: "Period start",
  to: "Through date",
  evidenceAt: "Evidence cutoff (UTC)",
  onHand: "On hand",
  held: "Returns Hold",
  netSales: "Net sales",
  cogs: "COGS",
  grossProfit: "Gross profit",
  forwardedInventory: "Forwarded stock",
  forwardedCogs: "Forwarded COGS",
  confirmedAt: "Order confirmed (UTC)",
  dispatchDates: "Dispatch dates",
  receiptDates: "Receipt dates",
  firstDispatch: "First dispatch",
  inventory: "Ending inventory at cost",
};
const label = (key: string) =>
  labels[key] ?? key[0].toUpperCase() + key.slice(1);
export type ReportSource = {
  kind: string;
  id: string;
  skuId?: string;
  warehouseId?: string;
  label?: string;
};
type Row = {
  cells: Record<string, string | number | null>;
  sources: ReportSource[];
  evidence?: {
    lineId: string;
    position?: number;
    sku?: string;
    unit?: string;
    outstanding: number;
    dispatched: number;
  }[] | Record<string, unknown>;
};
type Data = {
  rows: Row[];
  methodTotals?: {
    method: string;
    currency: string;
    inventory: string;
    cogs: string;
    netSales: string;
    grossProfit: string;
  }[];
  balances?: Row[];
  points?: { date: string; value: string | number }[];
  totals: Record<string, string | number | null>;
  notices?: { message: string }[];
  evidenceAt?: string;
  close?: { through: string } | null;
};
export type Selection = {
  area: string;
  report: string;
  filters: Record<string, string>;
};
type Props = {
  org: Org;
  items: Sku[];
  may: (right: string) => boolean;
  manage: boolean;
  valuation: boolean;
  selection: Selection;
  select: (s: Selection) => void;
  open: (source: ReportSource) => void;
};
function Overview({
  entry,
  org,
  choose,
  selected,
}: {
  entry: string[];
  org: Org;
  choose: () => void;
  selected: boolean;
}) {
  const [id, title, module] = entry;
  const data = useRead<Data>(module + "/reports/" + id + "/summary", org.id);
  const t = data.data?.totals;
  let value: string | number = t?.count ?? "—";
  let detail = id === "below-minimum" ? "SKU / warehouse pairs" : "Order lines";
  if (id === "commerce-stock") detail = "Store products";
  if (id === "commerce-amounts") detail = "Sales orders";
  if (!t) {
    detail = data.error ? "Request failed" : "Loading…";
  } else if (id === "first-dispatch") {
    value = t.eligible ? Number(Number(t.percentage).toFixed(2)) + "%" : "—";
    detail = t.eligible
      ? t.complete + " of " + t.eligible + " orders"
      : "No eligible first dispatches";
  } else if (id === "cash") {
    value = org.currency + " " + t.inflow;
    detail = "Inflow · " + org.currency + " " + t.outflow + " outflow";
  } else if (id === "outstanding") {
    value = org.currency + " " + t.receivables;
    detail = "Receivable · " + org.currency + " " + t.payables + " payable";
  } else if (id === "reconciliation") {
    detail = "Awaiting match";
  }
  return (
    <button className="report-metric" aria-pressed={selected} onClick={choose}>
      <span>{title}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
      <i aria-hidden="true">
        <Icon name="Forward" />
      </i>
    </button>
  );
}
function Minimum({
  row,
  org,
  done,
}: {
  row: Row;
  org: string;
  done: () => void;
}) {
  const source = row.sources[0],
    path = "inventory/reports/minimum";
  const key = { skuId: source.skuId!, warehouseId: source.warehouseId! };
  const write = useWrite(org, done);
  const history = useRead<
    {
      at: string;
      actor: { name: string };
      changes: { before: number | null; minimum: number | null };
    }[]
  >(path + "/history?" + new URLSearchParams(key), org);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const v = String(new FormData(e.currentTarget).get("minimum"));
        write.mutate({
          path,
          method: "PUT",
          body: { ...key, minimum: v === "" ? null : Number(v) },
        });
      }}
    >
      <label>
        Minimum for {row.cells.sku} at {row.cells.warehouse}
        <input
          name="minimum"
          type="number"
          min="0"
          step="1"
          defaultValue={row.cells.minimum ?? ""}
        />
      </label>
      <small>Leave blank to remove the minimum.</small>
      <button disabled={write.isPending}>Save minimum</button>
      <button type="button" onClick={done}>
        Close editor
      </button>
      {write.error && <p role="alert">{write.error.message}</p>}
      <details>
        <summary>Minimum history</summary>
        {history.error ? (
          <p role="alert">{history.error.message}</p>
        ) : history.data?.length ? (
          history.data.map((h) => (
            <p key={h.at}>
              {h.at} · {h.actor.name} · {h.changes.before ?? "Unset"} →{" "}
              {h.changes.minimum ?? "Unset"}
            </p>
          ))
        ) : (
          "No changes recorded"
        )}
      </details>
    </form>
  );
}
export function Reports({
  org,
  items,
  may,
  manage,
  valuation,
  selection,
  select,
  open,
}: Props) {
  const available = catalog.filter(([id, , module]) =>
    id === "margin" ? valuation : may(module + ".view") && (!id.startsWith("commerce-") || may("sales.view")),
  );
  const areas = ["Operations", "Finance"].filter((a) =>
    available.some((e) => (e[2] === "finance") === (a === "Finance")),
  );
  const area = areas.includes(selection.area) ? selection.area : areas[0];
  const entries = available.filter(
    (e) => (e[2] === "finance") === (area === "Finance"),
  );
  const [id, , module, fields] =
    entries.find((e) => e[0] === selection.report) ?? entries[0];
  const f = selection.filters;
  const [editing, edit] = useState<Row | null>(null);
  const [downloadError, setDownloadError] = useState("");
  const results = useRef<HTMLHeadingElement>(null);
  const set = (k: string, v: string) => {
    edit(null);
    select({ ...selection, filters: { ...f, [k]: v } });
  };
  const change = (report: string, nextArea = area) => {
    edit(null);
    setDownloadError("");
    select({ area: nextArea, report, filters: {} });
  };
  const query = new URLSearchParams(
    Object.entries(f).filter(([, v]) => !!v),
  ).toString();
  const path = module + "/reports/" + id;
  const missing = id === "margin" && !f.to;
  const request = useRead<Data>(path + "?" + query, org.id, !missing);
  const data = request.data;
  const options: Record<string, string[]> = {
    method: ["FIFO", "Moving average"],
    account: ["Cash", "Bank"],
    status:
      id === "reconciliation"
        ? ["Awaiting match", "Matched", "All"]
        : ["Confirmed", "Partially received", "Partially shipped", "Closed"],
  };
  async function download() {
    try {
      const params = new URLSearchParams(query);
      if (data?.evidenceAt) params.set("evidenceAt", data.evidenceAt);
      const exported = await api<Data>(path + "/export?" + params, org.id);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(exported, null, 2)], {
          type: "application/json",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = id + ".json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setDownloadError(String(e));
    }
  }
  const allowed = (s: ReportSource) =>
    may(
      ({ Sale: "sales", Purchase: "purchasing", Finance: "finance" }[s.kind] ??
        "inventory") + ".view",
    );
  function table(rows: Row[], settings = false) {
    if (!rows.length) return <p>No matching rows.</p>;
    const columns = Object.keys(rows[0].cells);
    return (
      <div className="report-scroll" tabIndex={0}>
        <table>
          <thead>
            <tr>
              {columns.map((k) => (
                <th key={k}>{label(k)}</th>
              ))}
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {columns.map((k) => (
                  <td key={k}>{r.cells[k] ?? "—"}</td>
                ))}
                <td>
                  {r.sources.filter(allowed).map((s, j) => (
                    <button key={j} onClick={() => open(s)}>
                      {s.label || s.kind}
                    </button>
                  ))}
                  {r.evidence != null && (
                    <details>
                      <summary>Evidence</summary>
                      {Array.isArray(r.evidence) ? (
                        <ul className="dispatch-evidence">
                          {r.evidence.map((line) => (
                            <li key={line.lineId}>
                              <strong>Line {line.position ?? line.lineId}{line.sku && ` · ${line.sku}`}</strong>
                              <span>{line.outstanding} outstanding before dispatch</span>
                              <span>{line.dispatched} dispatched{line.unit && ` (${line.unit})`}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <pre>{JSON.stringify(r.evidence, null, 2)}</pre>
                      )}
                    </details>
                  )}
                  {settings && manage && (
                    <button onClick={() => edit(r)}>Edit minimum</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  const chart = id === "cash" || (id === "movements" && !!f.skuId);
  const points = data?.points ?? [];
  const max = Math.max(1, ...points.map((p) => Math.abs(Number(p.value))));
  return (
    <section className="reports">
      <div className="report-heading">
        <h1>Reports</h1>
        <div className="access-sections">
          {areas.map((a) => (
            <button
              key={a}
              aria-pressed={a === area}
              onClick={() => change("", a)}
            >
              {a}
            </button>
          ))}
        </div>
      </div>
      <div className="report-overview">
        {entries
          .filter((e) =>
            [
              "below-minimum",
              "commerce-demand",
              "commerce-stock",
              "commerce-amounts",
              "needs-stock",
              "first-dispatch",
              "incoming",
              "cash",
              "outstanding",
              "reconciliation",
            ].includes(e[0]),
          )
          .map((e) => (
            <Overview
              key={e[0]}
              selected={id === e[0]}
              entry={e}
              org={org}
              choose={() => change(e[0])}
            />
          ))}
      </div>
      <div className="panel report-detail">
        <div className="report-toolbar">
          <label>
            Report
            <select value={id} onChange={(e) => change(e.target.value)}>
              {entries.map((e) => (
                <option key={e[0]} value={e[0]}>
                  {e[1]}
                </option>
              ))}
            </select>
          </label>
          {data && !request.error && !missing && (
            <button
              className="secondary report-export"
              aria-label="Export selected report"
              onClick={download}
            >
              <Icon name="Issues" />
              Export
            </button>
          )}
        </div>
        {id === "cash" && (
          <p>Account balances through the end date · {org.currency}</p>
        )}
        <div className="report-filters">
          {[...fields.split(" "), "search"].map((k) => (
            <label key={k}>
              {label(k)}
              {k === "warehouseId" ||
              (k === "skuId" && items.length) ||
              options[k] ? (
                <select
                  value={f[k] ?? ""}
                  onChange={(e) => set(k, e.target.value)}
                >
                  <option value="">
                    {k === "status" && id === "reconciliation"
                      ? "Awaiting match (default)"
                      : "All"}
                  </option>
                  {(k === "warehouseId"
                    ? org.warehouses.map((w) => [w.id, w.name])
                    : k === "skuId"
                      ? items.map((s) => [s.id, s.code])
                      : options[k].map((v) => [v, v])
                  ).map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={k === "from" || k === "to" ? "date" : "text"}
                  value={f[k] ?? ""}
                  onChange={(e) => set(k, e.target.value)}
                  placeholder={
                    k === "evidenceAt" ? "YYYY-MM-DDTHH:mm:ssZ" : undefined
                  }
                />
              )}
            </label>
          ))}
        </div>
        {id === "movements" && (
          <p>
            Opening and closing balances include every movement for the selected
            SKU and warehouse. Type and reference narrow the movement list.
          </p>
        )}
        {missing ? (
          <p>Choose a through date to calculate inventory at cost.</p>
        ) : request.error ? (
          <p role="alert">
            {request.error.message}{" "}
            <button onClick={() => request.refetch()}>Retry report</button>
          </p>
        ) : !data ? (
          <p>Loading report…</p>
        ) : (
          <>
            {data.close && (
              <p>Signed through {data.close.through.slice(0, 10)}</p>
            )}
            {data.evidenceAt && <p>Evidence cutoff {data.evidenceAt}</p>}
            {data.notices?.map((n, i) => (
              <p key={i}>{n.message}</p>
            ))}
            {id === "first-dispatch" && !data.totals.eligible && (
              <p>No eligible first dispatches.</p>
            )}
            <div className="report-cards">
              {Object.entries(data.totals)
                .filter(([key]) => key !== "count")
                .map(([k, v]) => (
                  <button
                    key={k}
                    onClick={() => {
                      if (id === "first-dispatch")
                        set(
                          "cohort",
                          k === "percentage" ? "Eligible" : label(k),
                        );
                      if (id === "cash") set("metric", k);
                      if (id === "outstanding")
                        set("type", k === "payables" ? "Bill" : "Invoice");
                      results.current?.focus();
                    }}
                  >
                    {label(k)}{" "}
                    {k === "percentage" && typeof v === "number"
                      ? Number(v.toFixed(2)) + "%"
                      : (v ?? "—")}
                  </button>
                ))}
            </div>
            {data.methodTotals?.map((m) => (
              <button key={m.method} onClick={() => set("method", m.method)}>
                {m.method} · {m.currency} · Ending stock {m.inventory} · Net
                sales {m.netSales} · COGS {m.cogs} · Gross profit{" "}
                {m.grossProfit}
              </button>
            ))}
            {chart && points.length > 0 && (
              <figure>
                <figcaption>
                  {id === "cash"
                    ? "Net external cash flow by payment date"
                    : "Closing stock by business date"}
                </figcaption>
                {points.map(({ date: d, value: v }) => (
                  <button
                    className="report-point"
                    key={d}
                    onClick={() => set("point", d)}
                  >
                    <span>{d}</span>
                    <i
                      style={{
                        width:
                          Math.max(1, (Math.abs(Number(v)) / max) * 45) + "%",
                      }}
                    />
                    {v}
                  </button>
                ))}
              </figure>
            )}
            {id === "movements" && !f.skuId && (
              <p>Select one SKU to see its stock trend.</p>
            )}
            {data.balances && id === "movements" && (
              <>
                <h3>Period balances in base units</h3>
                {table(data.balances)}
              </>
            )}
            {(f.cohort || f.point || f.metric) && (
              <button
                onClick={() =>
                  select({
                    ...selection,
                    filters: { ...f, cohort: "", point: "", metric: "" },
                  })
                }
              >
                Clear drill-down · {f.cohort || f.point || f.metric}
              </button>
            )}
            <h3 ref={results} tabIndex={-1}>
              Source rows <small>{data.rows.length}</small>
            </h3>
            {table(data.rows, id === "position" || id === "below-minimum")}
            {editing && (
              <Minimum
                key={JSON.stringify(editing.sources)}
                row={editing}
                org={org.id}
                done={() => edit(null)}
              />
            )}

            {downloadError && <p role="alert">{downloadError}</p>}
          </>
        )}
      </div>
    </section>
  );
}
