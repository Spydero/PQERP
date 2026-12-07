import { SkuPicker } from "./SkuPicker";
import type { Sku } from "../../lib/api";
import { useState } from "react";
import { useRead, useWrite, type Org } from "../../lib/api";
import { Worksheet, selection, type Line } from "./Worksheet";

export const path = "inventory/reports/replenishment";
const tabs = [
  "Overview",
  "Planning",
  "Procurement",
  "Policies",
  "History",
] as const;
const names = {
  disabled: "Disabled",
  target: "Reorder to target",
  fixed: "Fixed quantity",
  demand: "Demand only",
};
type Policy = {
  kind: keyof typeof names;
  reorderLevel?: number;
  target?: number;
  quantity?: number;
};
type Source = {
  lineId: string;
  orderId: string;
  reference: string;
  outstanding: number;
  confirmed?: boolean;
  unreserved?: number;
};
export type Row = {
  key: string;
  version: string;
  sku: string;
  skuId: string;
  warehouse: string;
  warehouseId: string;
  unit: string;
  policy: Policy;
  revision: number;
  preferred: string | null;
  constraints: { supplierId: string; minimum: number; multiple: number }[];
  available: number;
  onHand: number;
  held: number;
  reserved: number;
  minimum: number | null;
  belowMinimum: boolean;
  balance: number;
  immediateShortage: number;
  incoming: number;
  unreservedDemand: number;
  draftPurchases: number;
  demand: Source[];
  supply: Source[];
  coverage: null | {
    required: number;
    remaining: number;
    excess: number;
    draftsClearTrigger: boolean;
    uncoveredAfterBaseQuantity: number;
  };
};
export type Supplier = { id: string; name: string };
type Data = {
  rows: Row[];
  suppliers: Supplier[];
  currency: string;
  asOf: string;
};
type Event = {
  id: string;
  at: string;
  actor: { name: string };
  action: string;
  target: string;
  changes: {
    warehouseId?: string;
    before?: unknown;
    after?: unknown;
    currency?: string;
    evidence?: {
      row: Row;
      suggested: number;
      selection: Line & { reference: string };
    }[];
    drafts?: { id: string; reference: string }[];
  };
};
type Props = {
  org: Org;
  manage: boolean;
  buy: boolean;
  order: (id: string) => void;
  sale: (id: string) => void;
  stock: (sku: string, warehouse: string) => void;
};

export function Bars({
  values,
  choose,
}: {
  values: [string, number][];
  choose?: (i: number) => void;
}) {
  const max = Math.max(1, ...values.map((v) => Math.abs(v[1])));
  return (
    <div className="rp-bars">
      {values.map(([label, n], i) => {
        const content = (
          <>
            <span>{label}</span>
            <strong>{n}</strong>
            <span className="rp-track">
              <i
                style={{
                  width: (Math.abs(n) / max) * 100 + "%",
                  background: n < 0 ? "#a85629" : undefined,
                }}
              />
            </span>
          </>
        );
        return choose ? (
          <button type="button" key={label} onClick={() => choose(i)}>
            {content}
          </button>
        ) : (
          <div key={label}>{content}</div>
        );
      })}
    </div>
  );
}

export function Replenishment({ org, manage, buy, order, sale, stock }: Props) {
  const [tab, setTab] = useState<(typeof tabs)[number]>("Overview");
  const [warehouse, setWarehouse] = useState(""),
    [skuId, setSkuId] = useState(""),
    [metric, setMetric] = useState(-1);
  const [lines, setLines] = useState<Line[]>([]);
  const items = useRead<Sku[]>("inventory/skus", org.id);
  const data = useRead<Data>(path, org.id);
  const history = useRead<Event[]>(
    path + "/history",
    org.id,
    tab === "History",
  );
  if (data.error)
    return (
      <p role="alert">
        {data.error.message}{" "}
        <button onClick={() => data.refetch()}>Retry</button>
      </p>
    );
  if (!data.data) return <p role="status">Loading replenishment…</p>;
  const { rows, suppliers, currency, asOf } = data.data;
  const metrics: [string, (r: Row) => boolean][] = [
    ["Below minimum stock", (r) => r.belowMinimum],
    ["Immediate shortage", (r) => r.immediateShortage > 0],
    ["Items requiring replenishment", (r) => !!r.coverage?.required],
    ["Awaiting delivery", (r) => r.incoming > 0],
  ];
  const visible = rows.filter(
    (r) =>
      (!warehouse || r.warehouseId === warehouse) &&
      (!skuId || r.skuId === skuId),
  );
  const counts = (items: Row[]): [string, number][] =>
    metrics.map(([name, test]) => [name, items.filter(test).length]);
  function drill(id: string, index: number) {
    setWarehouse(id);
    setMetric(index);
    setTab("Planning");
  }
  return (
    <section className="reports rp">
      <div className="report-heading">
        <h1>Replenishment</h1>
        <div className="access-sections">
          {tabs.map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t}
              {t === "Procurement" && lines.length
                ? " (" + lines.length + ")"
                : ""}
            </button>
          ))}
        </div>
      </div>
      <div className="report-toolbar">
        <small>As of {new Date(asOf).toLocaleString()}</small>
        <button
          className="secondary"
          disabled={data.isFetching}
          onClick={() => {
            data.refetch();
            items.refetch();
            if (tab === "History") history.refetch();
          }}
        >
          Refresh
        </button>
      </div>
      {tab !== "History" && tab !== "Procurement" && (
        <>
          <div className="report-filters">
            <label>
              Warehouse
              <select
                value={warehouse}
                onChange={(e) => setWarehouse(e.target.value)}
              >
                <option value="">All active warehouses</option>
                {org.warehouses
                  .filter((w) => w.active)
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
              </select>
            </label>
            {items.error ? <p role="alert">Could not load SKU names. Refresh to retry.</p> :
              !items.data ? <p role="status">Loading SKUs…</p> :
              <SkuPicker items={items.data} selected={skuId} choose={setSkuId}/>}
            {tab === "Planning" && (
              <label>
                Show
                <select
                  value={metric}
                  onChange={(e) => setMetric(Number(e.target.value))}
                >
                  <option value={-1}>All items</option>
                  {metrics.map(([name], i) => (
                    <option key={name} value={i}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {!visible.length && <p>No matching items in active warehouses.</p>}
        </>
      )}
      {tab === "Overview" && (
        <>
          <div className="report-overview">
            {counts(visible).map(([name, n], i) => (
              <button
                key={name}
                className="report-metric"
                onClick={() => drill(warehouse, i)}
              >
                <span>{name}</span>
                <strong>{n}</strong>
                <small>{n === 1 ? "SKU and warehouse pair" : "SKU and warehouse pairs"}</small>
              </button>
            ))}
          </div>
          <h2>Warehouse stock health</h2>
          <div className="rp-count-guide">
            <span>Select a bar to view the matching items.</span>
            <details>
              <summary><span aria-hidden="true">ⓘ</span> How counts work</summary>
              <ul>
                <li>Each SKU counts once per warehouse in each category that applies.</li>
                <li>Items requiring replenishment include those already covered by purchase drafts.</li>
                <li>Awaiting delivery includes confirmed orders with units still due, even after a partial delivery.</li>
              </ul>
            </details>
          </div>
          {org.warehouses
            .filter((w) => visible.some((r) => r.warehouseId === w.id))
            .map((w) => (
              <section className="panel" key={w.id}>
                <h3>{w.name}</h3>
                <Bars
                  values={counts(visible.filter((r) => r.warehouseId === w.id))}
                  choose={(i) => drill(w.id, i)}
                />
              </section>
            ))}
        </>
      )}
      {tab === "Planning" && (
        <>
          {metric >= 0 && !visible.some(metrics[metric][1]) && (
            <p>No items meet this condition.</p>
          )}
          {visible
            .filter((r) => metric < 0 || metrics[metric][1](r))
            .map((r) => (
              <details className="panel" key={r.key}>
                <summary>
                  <strong>
                    {r.sku} · {r.warehouse}
                  </strong>{" "}
                  {names[r.policy.kind]} · Available {r.available} · Immediate
                  shortage {r.immediateShortage}
                  {r.coverage && <> · Required {r.coverage.required} {r.unit}</>}
                  {r.incoming > 0 && <> · Awaiting delivery {r.incoming} {r.unit}</>}
                </summary>
                <p>
                  On hand {r.onHand} less held {r.held} and reserved{" "}
                  {r.reserved}. Stock warning minimum {r.minimum ?? "unset"}.
                </p>
                <button
                  className="secondary"
                  onClick={() => stock(r.skuId, r.warehouseId)}
                >
                  Open stock
                </button>
                <h3>Supply and demand · {r.unit}</h3>
                <Bars
                  values={[
                    ["Available now", r.available],
                    ["Unreserved demand", -r.unreservedDemand],
                    ["Confirmed incoming", r.incoming],
                    ["Planning balance", r.balance],
                  ]}
                />
                <p>
                  Incoming quantities cannot be promised until receipt.{" "}
                  {r.policy.reorderLevel !== undefined &&
                    "Reorder below " + r.policy.reorderLevel + ". "}
                  {r.policy.target !== undefined &&
                    "Target " + r.policy.target + "."}
                  {r.policy.quantity !== undefined &&
                    "One batch of " + r.policy.quantity + "."}
                </p>
                {r.demand.map((l) => (
                  <button
                    className="secondary"
                    key={l.lineId}
                    onClick={() => sale(l.orderId)}
                  >
                    {l.reference} · {l.unreserved} unreserved
                  </button>
                ))}
                {r.supply.map((l) => (
                  <button
                    className="secondary"
                    key={l.lineId}
                    onClick={() => order(l.orderId)}
                  >
                    {l.reference} · {l.outstanding}{" "}
                    {l.confirmed ? "incoming" : "draft"}
                  </button>
                ))}
                {r.coverage && (
                  <>
                    <p>
                      Requirement {r.coverage.required} · Open drafts{" "}
                      {r.draftPurchases} · Remaining {r.coverage.remaining} ·
                      Excess in drafts {r.coverage.excess}
                    </p>
                    {r.coverage.uncoveredAfterBaseQuantity > 0 && (
                      <p>
                        Demand still uncovered after the suggested quantity and
                        confirmed supply:{" "}
                        {r.coverage.uncoveredAfterBaseQuantity}
                      </p>
                    )}
                    {buy && r.coverage.required > 0 && (
                      <button
                        disabled={lines.some((l) => l.key === r.key)}
                        onClick={() =>
                          setLines([...lines, selection(r, r.preferred ?? "")])
                        }
                      >
                        {lines.some((l) => l.key === r.key)
                          ? "In worksheet"
                          : "Add to worksheet"}
                      </button>
                    )}
                  </>
                )}
                <h3>Other warehouses</h3>
                <p>
                  {rows.some((o) => o.skuId === r.skuId && o.key !== r.key)
                    ? "Review each location’s needs before deciding whether to transfer."
                    : "No other active warehouses."}
                </p>
                {rows
                  .filter((o) => o.skuId === r.skuId && o.key !== r.key)
                  .map((o) => (
                    <p key={o.key}>
                      {o.warehouse} · {o.available} available ·{" "}
                      {o.unreservedDemand} unreserved demand
                    </p>
                  ))}
              </details>
            ))}
        </>
      )}
      {tab === "Policies" &&
        visible.map((r) => (
          <details key={r.key} className="panel">
            <summary>
              {r.sku} · {r.warehouse} · {names[r.policy.kind]}
            </summary>
            <Settings
              key={r.version}
              row={r}
              suppliers={suppliers}
              org={org.id}
              manage={manage}
            />
          </details>
        ))}
      <div hidden={tab !== "Procurement"}>
        {buy ? (
          <Worksheet
            {...{
              org: org.id,
              rows,
              suppliers,
              currency,
              lines,
              setLines,
              order,
            }}
          />
        ) : (
          <p>Preparing purchases requires Purchasing draft access.</p>
        )}
      </div>
      {tab === "History" &&
        (history.error ? (
          <p role="alert">{history.error.message}</p>
        ) : !history.data ? (
          <p>Loading history…</p>
        ) : !history.data.length ? (
          <p>No planning decisions recorded.</p>
        ) : (
          history.data.map((e) => (
            <details className="panel" key={e.id}>
              <summary>
                {new Date(e.at).toLocaleString()} · {e.actor.name} ·{" "}
                {e.action.split(".")[1]} ·{" "}
                {rows.find((r) => r.skuId === e.target)?.sku ?? e.target}
              </summary>
              {e.changes.drafts?.map((d) => (
                <button key={d.id} onClick={() => order(d.id)}>
                  {d.reference}
                </button>
              ))}
              {e.changes.evidence?.map(({ row, selection: l, suggested }) => (
                <div key={row.key}>
                  <h3>
                    {row.sku} · {row.warehouse} · {l.reference}
                  </h3>
                  <p>
                    {names[row.policy.kind]} · Available {row.available} ·
                    Unreserved demand {row.unreservedDemand} · Incoming{" "}
                    {row.incoming} · Planning balance {row.balance}
                  </p>
                  <p>
                    Required {row.coverage?.required} · Existing drafts{" "}
                    {row.draftPurchases} · Suggested {suggested} · Selected{" "}
                    {l.quantity} {row.unit} at {l.price} {e.changes.currency}
                  </p>
                  {l.reviewed && <p>Existing drafts reviewed.</p>}
                  {l.reason && <p>Buyer note · {l.reason}</p>}
                </div>
              ))}
              {!e.changes.evidence && (
                <p>
                  {
                    org.warehouses.find((w) => w.id === e.changes.warehouseId)
                      ?.name
                  }{" "}
                  · {describe(e.changes.before, suppliers)} →{" "}
                  {describe(e.changes.after, suppliers)}
                </p>
              )}
              <details>
                <summary>Recorded evidence</summary>
                <pre>{JSON.stringify(e.changes, null, 2)}</pre>
              </details>
            </details>
          ))
        ))}
    </section>
  );
}

function describe(value: unknown, suppliers: Supplier[]): string {
  if (value == null) return "None";
  if (typeof value === "string")
    return suppliers.find((s) => s.id === value)?.name ?? value;
  if (typeof value === "object")
    return Object.entries(value)
      .map(([k, v]) =>
        k === "kind" ? names[v as Policy["kind"]] : k + " " + v,
      )
      .join(" · ");
  return String(value);
}

function Settings({
  row: r,
  suppliers,
  org,
  manage,
}: {
  row: Row;
  suppliers: Supplier[];
  org: string;
  manage: boolean;
}) {
  const [kind, setKind] = useState(r.policy.kind),
    [supplier, setSupplier] = useState(r.preferred ?? suppliers[0]?.id ?? "");
  const save = useWrite(org);
  const rule = r.constraints.find((c) => c.supplierId === supplier);
  const previous = {
    minimum: rule?.minimum ?? 0,
    multiple: rule?.multiple ?? 1,
  };
  const { warehouseId, skuId, revision } = r;
  const put = (part: string, body: unknown) =>
    save.mutate({ path: path + "/" + part, method: "PUT", body });
  const number = (name: string, title: string, value?: number, min = 0) => (
    <label>
      {title}
      <input
        type="number"
        name={name}
        min={min}
        max={2147483647}
        required
        defaultValue={value}
      />
    </label>
  );
  const options = suppliers.map((s) => (
    <option key={s.id} value={s.id}>
      {s.name}
    </option>
  ));
  return (
    <fieldset disabled={!manage || save.isPending}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          put("policy", {
            warehouseId,
            skuId,
            revision,
            policy: {
              kind,
              ...Object.fromEntries([...f].map(([k, v]) => [k, Number(v)])),
            },
          });
        }}
      >
        <label>
          Policy
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as Policy["kind"])}
          >
            {(["target", "fixed", "demand", "disabled"] as const).map((k) => (
              <option key={k} value={k}>
                {names[k]}
              </option>
            ))}
          </select>
        </label>
        {(kind === "target" || kind === "fixed") &&
          number("reorderLevel", "Reorder below", r.policy.reorderLevel)}
        {kind === "target" && number("target", "Target", r.policy.target)}
        {kind === "fixed" &&
          number("quantity", "Batch quantity", r.policy.quantity, 1)}
        {manage && <button>Save policy</button>}
      </form>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          put("supplier", {
            warehouseId,
            skuId,
            previous: r.preferred,
            supplierId: new FormData(e.currentTarget).get("supplier") || null,
          });
        }}
      >
        <label>
          Preferred supplier at {r.warehouse}
          <select name="supplier" defaultValue={r.preferred ?? ""}>
            <option value="">None</option>
            {options}
          </select>
        </label>
        {manage && <button>Save preference</button>}
      </form>
      {supplier && (
        <form
          key={supplier}
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            put("supplier", {
              skuId,
              supplierId: supplier,
              previous,
              minimum: Number(f.get("minimum")),
              multiple: Number(f.get("multiple")),
            });
          }}
        >
          <label>
            Supplier rules across all warehouses
            <select
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
            >
              {options}
            </select>
          </label>
          {number("minimum", "Minimum purchase", previous.minimum)}
          {number("multiple", "Order multiple", previous.multiple, 1)}
          {manage && <button>Save supplier rules</button>}
        </form>
      )}
      {save.error && <p role="alert">{save.error.message}</p>}
      {save.isSuccess && <p>Saved.</p>}
    </fieldset>
  );
}
