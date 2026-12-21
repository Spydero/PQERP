import { Intake } from "./Intake";
import { useState } from "react";
import { fields, useRead, useWrite, type Org, type Sku } from "../../lib/api";
import { OrderSku } from "../catalog/OrderSku";

type Line = {
  id: string;
  externalLineId?:string;
  position: number;
  sku: { code: string };
  unit: string;
  price: string;
  ordered: number;
  reserved: number;
  billed:number; eligible:number;
  awaiting: number;
  shipped: number;
  cancelled: number;
  outstanding: number;
};
type EventLine = { lineId?: string; quantity?: number; reason?: string; reserved?: number };
type Order = {
  id: string;
  source?: { external:string;status:string;reason:string;connection:{name:string} };
  reference: string;
  customer: { name: string };
  warehouse: { name: string };
  currency: string;
  status: string;
  revision: number;
  billingRequired:boolean; priceBasis:string|null; invoices:{id:string;number:string|null;reference:string}[];
  lines: Line[];
  shipments: {
    id: string;
    reference: string;
    effective: string;
    items: {
      lineId: string;
      issueId: string;
      issue: { quantity: number; unit: string };
    }[];
  }[];
  events: {
    id: string;
    action: string;
    at: string;
    actor: { name: string };
    changes: { reason?: string; lines?: EventLine[]; shipmentId?: string } | EventLine[] | null;
  }[];
};
const path = "sales/orders";

export function Sales({
  org,
  items,
  open, admin, edit,
}: {
  org: Org;
  admin:boolean; edit:boolean;
  items: Sku[];
  open: (id: string) => void;
}) {
  const customers = useRead<{ id: string; name: string }[]>(
    "sales/customers",
    org.id,
  );
  const setup=useRead<{profile:{basis:string}|null}>("finance/setup",org.id);
  const orders = useRead<Order[]>(path, org.id);
  const [mode, setMode] = useState("list");
  const [rows, setRows] = useState([0]);
  const add = useWrite(org.id, () => setMode("list"));
  const create = useWrite<Order>(org.id, (o) => open(o.id));
  return (
    <>
      <div className="heading">
        <h1>
          {mode === "list"
            ? "Sales"
            : mode === "intake" ? "Order intake" : mode === "customer"
              ? "New customer"
              : "New sales order"}
        </h1>
        {mode === "intake" && <button className="secondary" onClick={() => setMode("list")}>Back to Sales</button>}
        {mode === "list" && (
          <div className="actions">
            <button className="secondary" onClick={() => setMode("intake")}>Commerce intake</button>
            <button className="secondary" onClick={() => setMode("customer")}>
              Add customer
            </button>
            <button
              disabled={!customers.data?.length || !items.length}
              onClick={() => {
                setRows([0]);
                setMode("order");
              }}
            >
              New sales order
            </button>
          </div>
        )}
      </div>
      {mode==="intake" && <Intake org={org} items={items} customers={customers.data??[]} admin={admin} edit={edit} open={open}/>}
      {mode === "list" && (
        <>
          <section className="panel">
            <h2>Sales orders</h2>
            {orders.isPending && <p>Loading sales orders…</p>}
            {orders.error && <div role="alert">
              <p>Couldn’t load sales orders. {orders.error.message} {orders.data?.length ? "Showing the last available orders." : null}</p>
              <button className="secondary" disabled={orders.isFetching} onClick={() => orders.refetch()}>Retry sales orders</button>
            </div>}
            {orders.isSuccess && !orders.isFetching && orders.data.length === 0 && <p>No sales orders yet.</p>}
            {orders.data?.map((o) => (
              <div key={o.id} className="row document-row">
                <button className="link" onClick={() => open(o.id)}>
                  {o.source ? o.source.connection.name+" · "+o.source.external : o.reference}
                </button>
                <span>{o.customer.name}</span>
                <span>{o.status}</span>
              </div>
            ))}
          </section>
          <section className="panel">
            <h2>Customers</h2>
            {customers.isPending && <p>Loading customers…</p>}
            {customers.error && <div role="alert">
              <p>Couldn’t load customers. {customers.error.message}</p>
              <button className="secondary" disabled={customers.isFetching} onClick={() => customers.refetch()}>Retry customers</button>
            </div>}
            {customers.data?.length === 0 && (
              <p>Add a customer to start a sales order.</p>
            )}
            {customers.data?.map((c) => (
              <p key={c.id}>{c.name}</p>
            ))}
          </section>
        </>
      )}
      {mode === "customer" && (
        <section className="panel document-form">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              add.mutate({
                path: "sales/customers",
                body: fields(e.currentTarget),
              });
            }}
          >
            <label>
              Customer name
              <input name="name" required maxLength={160} />
            </label>
            <div className="actions">
              <button disabled={add.isPending}>Save customer</button>
              <button
                type="button"
                className="secondary"
                onClick={() => setMode("list")}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}
      {mode === "order" && (
        <section className="panel document-form">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = fields(e.currentTarget);
              create.mutate({
                path,
                body: {
                  customerId: f.customerId,priceBasis:f.priceBasis,
                  warehouseId: f.warehouseId,
                  reference: f.reference,
                  lines: rows.map((i) => ({
                    skuId: f["sku" + i],
                    ordered: Number(f["qty" + i]),
                    price: f["price" + i],
                  })),
                },
              });
            }}
          >
            <label>
              Order reference
              <input name="reference" required maxLength={160} />
            </label>
            <div className="grid">
              <label>
                Customer
                <select name="customerId">
                  {customers.data?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Fulfillment warehouse
                <select name="warehouseId">
                  {org.warehouses
                    .filter((w) => w.active)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            <label>Agreed price basis<select name="priceBasis" defaultValue={setup.data?.profile?.basis??"Exclusive"}><option>Exclusive</option><option>Inclusive</option></select></label>
            {rows.map((i, n) => (
              <fieldset className="purchase-line" key={i}>
                <legend>Line {n + 1}</legend>
                <div className="purchase-line-fields">
                  <OrderSku items={items} name={"sku" + i} />
                  <label>
                    Ordered quantity
                    <input
                      type="number"
                      name={"qty" + i}
                      min="1"
                      max="2147483647"
                      required
                      defaultValue="1"
                    />
                  </label>
                  <label>
                    Unit price ({org.currency})
                    <input
                      type="number"
                      min="0"
                      step=".0001"
                      name={"price" + i}
                      required
                    />
                  </label>
                </div>
                {rows.length > 1 && (
                  <button
                    type="button"
                    className="link"
                    onClick={() => setRows(rows.filter((r) => r !== i))}
                  >
                    Remove line {n + 1}
                  </button>
                )}
              </fieldset>
            ))}
            <div className="actions">
              <button
                type="button"
                className="secondary"
                disabled={rows.length >= 50}
                onClick={() => setRows([...rows, Math.max(...rows) + 1])}
              >
                Add line
              </button>
              <button disabled={create.isPending}>Save order draft</button>
              <button
                type="button"
                className="secondary"
                onClick={() => setMode("list")}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}
      {(add.error || create.error) && (
        <p role="alert">
          {
            (add.error || create.error)
              ?.message
          }
        </p>
      )}
    </>
  );
}

export function SaleDetail({
  org,
  id,
  manage,
  openIssue,openInvoice,
}: {
  org: Org;
  id: string;
  manage: boolean;
  openIssue: (id: string) => void; openInvoice:(id:string)=>void;
}) {
  const base = path + "/" + id;
  const query = useRead<Order>(base, org.id);
  const [mode, setMode] = useState("");
  const [requestId, setRequest] = useState("");
  const [allocation, setAllocation] = useState<{revision: number; message: string} | null>(null);
  const write = useWrite<Order>(org.id, () => setMode(""));
  const prepare=useWrite<{id:string}>(org.id,d=>openInvoice(d.id));
  const o = query.data;
  if (!o) return <p>{query.error?.message || "Loading sales order…"}</p>;
  const ship = mode === "ship";
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: org.timezone,
  }).format(new Date());
  const rows = o.lines.filter((l) => (ship ? l.reserved : l.outstanding) > 0);
  return (
    <>
      <div className="sales-order-header">
        <div className="heading">
          <h1>Sales order {o.source ? `#${o.source.external.replace(/^#/, "")}` : o.reference}</h1>
          <span className="status">{o.status}</span>
        </div>
        {o.source && <p>{o.source.connection.name} · {o.source.status} {o.source.reason}</p>}
      </div>
      <section className="panel">
        <div className="heading">
          <h2>{o.customer.name}</h2>
          <span>
            {o.warehouse.name} · {o.currency}
          </span>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                {[
                  "SKU",
                  "Unit price",
                  "Ordered",
                  "Reserved",
                  "Awaiting stock",
                  "Shipped",
                  "Cancelled",
                  "Outstanding","Billed","Eligible to bill",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {o.lines.map((l) => (
                <tr key={l.id}>
                  {[
                    l.sku.code+(l.externalLineId?" · "+l.externalLineId:""),
                    l.price,
                    l.ordered,
                    l.reserved,
                    l.awaiting,
                    l.shipped,
                    l.cancelled,
                    l.outstanding,l.billed,l.eligible,
                  ].map((v, i) => (
                    <td key={i}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!mode && o.status !== "Closed" && (
          <div className="actions purchase-actions">
            {manage && o.status === "Draft" && (
              <button
                disabled={write.isPending}
                onClick={() =>
                  write.mutate({
                    path: base + "/confirm",
                    body: { revision: o.revision },
                  })
                }
              >
                Confirm sales order
              </button>
            )}
            {manage &&
              o.status !== "Draft" &&
              o.lines.some((l) => l.awaiting) && (
                <button
                  disabled={write.isPending}
                  onClick={() => {
                    setAllocation(null);
                    write.mutate({
                      path: base + "/allocate",
                      body: { revision: o.revision },
                    }, { onSuccess: result => {
                      const changes = result.lines.flatMap(line => {
                        const previous = o.lines.find(item => item.id === line.id);
                        const added = line.reserved - (previous?.reserved ?? 0);
                        return added > 0 ? [`${line.sku.code} × ${added}`] : [];
                      });
                      const message = changes.length
                        ? `Reserved at ${o.warehouse.name}: ${changes.join(", ")}.`
                        : `No stock available at ${o.warehouse.name} for the items awaiting stock.`;
                      setAllocation({revision: result.revision, message});
                    } });
                  }}
                >
                  {write.isPending && write.variables?.path === base + "/allocate" ? "Checking stock…" : "Allocate available stock"}
                </button>
              )}
            {o.lines.some((l) => l.reserved) && (
              <button
                onClick={() => {
                  setRequest(crypto.randomUUID());
                  setMode("ship");
                }}
              >
                Ship items
              </button>
            )}
            {manage && (
              <button className="secondary" onClick={() => setMode("cancel")}>
                Cancel quantities
              </button>
            )}
          </div>
        )}
        <div role="status" className="allocation-feedback">{!mode && allocation?.revision === o.revision && allocation.message}</div>
      </section>
      {mode && (
        <section className="panel document-form">
          <h2>{ship ? "Ship items" : "Cancel quantities"}</h2>
          <form
            key={o.revision}
            onSubmit={(e) => {
              e.preventDefault();
              const f = fields(e.currentTarget);
              const lines = rows
                .map((l) => ({ lineId: l.id, quantity: Number(f[l.id]) }))
                .filter((l) => l.quantity > 0);
              if(ship && ((e.nativeEvent as SubmitEvent).submitter?.getAttribute("value")==="invoice" || o.billingRequired)){
                prepare.mutate({path:"finance/documents",body:{kind:"Invoice",orderId:o.id,reference:f.reference||o.reference,requestId,effective:f.date,lines}});
                return;
              }
              write.mutate({
                path: base + (ship ? "/shipments" : "/cancel"),
                body: ship
                  ? {
                      requestId,
                      effective: f.date,
                      reference: f.reference,
                      lines,
                    }
                  : { revision: o.revision, reason: f.reason, lines },
              });
            }}
          >
            {ship ? (
              <div className="grid">
                <label>
                  Dispatch date
                  <input
                    name="date"
                    type="date"
                    required
                    max={today}
                    defaultValue={today}
                  />
                </label>
                <label>
                  Shipment reference
                  <input name="reference" required={o.billingRequired} maxLength={160} />
                </label>
              </div>
            ) : (
              <label>
                Reason for cancellation
                <input name="reason" required maxLength={160} />
              </label>
            )}
            {rows.map((l) => (
              <label key={l.id}>
                Line {l.position} · {l.sku.code} ·{" "}
                {ship ? l.reserved : l.outstanding}{" "}
                {ship ? "reserved" : "outstanding"}
                <input
                  name={l.id}
                  type="number"
                  required
                  min="0"
                  max={ship ? l.reserved : l.outstanding}
                  defaultValue="0"
                />
              </label>
            ))}
            <div className="actions">
              {ship && <button value="invoice" disabled={prepare.isPending}>Prepare dispatch invoice</button>}
              {(!ship || !o.billingRequired) && <button disabled={write.isPending}>{ship?"Post shipment":"Confirm cancellation"}</button>}
              <button
                className="secondary"
                type="button"
                onClick={() => setMode("")}
              >
                Back to order
              </button>
            </div>
          </form>
        </section>
      )}
      {o.invoices?.map(d=><button className="link" key={d.id} onClick={()=>openInvoice(d.id)}>{d.number??"Draft invoice"} · {d.reference}</button>)}
      {prepare.error && <p role="alert">{prepare.error.message}</p>}
      {write.error && <p role="alert">{write.error.message}</p>}
      {o.shipments.length > 0 && (
        <section className="panel">
          <h2>Shipments</h2>
          {o.shipments.map((s) => (
            <div key={s.id}>
              <p>
                {s.reference || s.id} · {s.effective.slice(0, 10)}
              </p>
              {s.items.map((i) => (
                <div className="row" key={i.issueId}>
                  <span>
                    {o.lines.find((l) => l.id === i.lineId)?.sku.code} ·{" "}
                    {i.issue.quantity} {i.issue.unit}
                  </span>
                  <button className="link" onClick={() => openIssue(i.issueId)}>
                    View issue · line{" "}
                    {o.lines.find((l) => l.id === i.lineId)?.position}
                  </button>
                </div>
              ))}
            </div>
          ))}
        </section>
      )}
      <section className="panel">
        <h2>Order history</h2>
        {o.source && <details className="sales-order-reference"><summary>PQERP order reference</summary><p>{o.reference}</p></details>}
        <ol className="sales-history">
          {o.events.map(event => {
            const changes = event.changes;
            const entries = Array.isArray(changes) ? changes : changes?.lines ?? [];
            const reason = Array.isArray(changes) ? undefined : changes?.reason;
            const shipment = !Array.isArray(changes) && changes?.shipmentId
              ? o.shipments.find(item => item.id === changes.shipmentId) : undefined;
            const title = event.action === "sales.cancelled" ? "Quantities cancelled"
              : event.action.replace("sales.", "Order ").replace("return.", "Return ");
            return <li key={event.id}>
              <strong>{title}</strong>
              <div className="sales-history-meta">{event.actor.name} · <time dateTime={event.at}>
                {new Date(event.at).toLocaleString(undefined, { timeZone: org.timezone, timeZoneName: "short" })}
              </time></div>
              {event.action === "sales.confirmed" && Array.isArray(changes) && !entries.length &&
                <div>No stock reserved at confirmation.</div>}
              {shipment && <div>Shipment {shipment.reference}</div>}
              {entries.map((entry, index) => {
                const line = o.lines.find(item => item.id === entry.lineId);
                return <div key={index}>
                  {typeof entry.quantity === "number" && <>
                    {line ? `Line ${line.position} · ${line.sku.code}` : "Quantity"} × {entry.quantity}
                    {["sales.confirmed", "sales.allocated"].includes(event.action) && " reserved"}
                  </>}
                  {typeof entry.reserved === "number" && <> · {entry.reserved} reserved again</>}
                  {entry.reason && <div>Reason: {entry.reason}</div>}
                </div>;
              })}
              {reason && <div>Reason: {reason}</div>}
            </li>;
          })}
        </ol>
      </section>
    </>
  );
}
