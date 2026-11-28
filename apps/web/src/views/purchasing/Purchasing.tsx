import { useState } from "react";
import { fields, useRead, useWrite, type Org, type Sku } from "../../lib/api";

type Supplier = { id: string; name: string };
type Line = {
  id: string;
  position: number;
  sku: Pick<Sku, "id" | "code" | "unit">;
  unit: string;
  price: string;
  ordered: number;
  received: number;
  cancelled: number;
  outstanding: number;
};
type Order = {
  id: string;
  reference: string;
  supplier: Supplier;
  warehouse: { name: string };
  currency: string;
  revision: number;
  status: string;
  lines: Line[];
};
type Detail = Order & {
  arrivalReviews: {
    id:string; effective:string; reference:string; arrivalTime:string; evidence:string;
    lines:{lineId:string; quantity:number; cost:string; countId:string|null}[];
    decision:"approved"|"rejected"|null; reason:string|null;
  }[];
  deliveries: {
    id: string;
    effective: string;
    reference: string;
    receipts: {
      lineId: string;
      receiptId: string;
      receipt: {
        quantity: number;
        cost: string;
        movement: { reversal: unknown };
      };
    }[];
  }[];
  events: {
    id: string;
    action: string;
    at: string;
    actor: { name: string };
    changes: { reason?: string; reference?: string }[] | null;
  }[];
};
const orders = "purchasing/orders";
function OrderSku({items, name}: {items:Sku[]; name:string}) {
  const [selected, select] = useState("");
  const sku = items.find(item => item.id === selected);
  return <div className="field">
    <label>SKU
      <select name={name} required value={selected} onChange={e=>select(e.target.value)} aria-describedby={sku ? name+"-identity" : undefined}>
        <option value="" disabled>Select a SKU</option>
        {items.map(item=><option key={item.id} value={item.id}>{item.code} · {item.product.name}</option>)}
      </select>
    </label>
    {sku && <small id={name+"-identity"} className="sku-identity">{sku.code} · {sku.product.name}</small>}
  </div>;
}
export function Purchasing({
  org,
  items,
  open,
}: {
  org: Org;
  items: Sku[];
  open: (id: string) => void;
}) {
  const suppliers = useRead<Supplier[]>("purchasing/suppliers", org.id);
  const list = useRead<Order[]>(orders, org.id);
  const [mode, setMode] = useState<"list" | "supplier" | "order">("list");
  const [supplierId, setSupplier] = useState("");
  const [rows, setRows] = useState([0]);
  const supplier = useWrite<Supplier>(org.id, (s) => {
    setSupplier(s.id);
    setMode("list");
  });
  const save = useWrite<Order>(org.id, (o) => open(o.id));
  const error =
    suppliers.error ||
    list.error ||
    (mode === "supplier" ? supplier.error : save.error);
  return (
    <>
      <div className="heading">
        <h1>
          {mode === "order"
            ? "New purchase order"
            : mode === "supplier"
              ? "New supplier"
              : "Purchasing"}
        </h1>
        {mode === "list" && (
          <div className="actions">
            <button className="secondary" onClick={() => setMode("supplier")}>
              Add supplier
            </button>
            <button
              disabled={!suppliers.data?.length || !items.length}
              onClick={() => {
                setRows([0]);
                setMode("order");
              }}
            >
              New purchase order
            </button>
          </div>
        )}
      </div>
      {mode === "supplier" && (
        <section className="panel document-form">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              supplier.mutate({
                path: "purchasing/suppliers",
                body: fields(e.currentTarget),
              });
            }}
          >
            <label>
              Supplier name
              <input required maxLength={160} name="name" />
            </label>
            <div className="actions">
              <button disabled={supplier.isPending}>Save supplier</button>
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
      {mode === "list" && (
        <div className="warehouse-layout">
          <section className="panel">
            <h2>Purchase orders</h2>
            {list.data?.map((o) => (
              <div className="row document-row" key={o.id}>
                <button className="link" onClick={() => open(o.id)}>
                  {o.reference}
                </button>
                <span>{o.supplier.name}</span>
                <span>{o.status}</span>
              </div>
            ))}
            {list.data?.length === 0 && <p>{!items.length ? "Create a SKU in Catalog to use on a purchase order." : "No purchase orders yet."}</p>}
          </section>
          <section className="panel">
            <h2>Suppliers</h2>
            {suppliers.data?.map((s) => (
              <p key={s.id}>{s.name}</p>
            ))}
            {suppliers.data?.length === 0 && (
              <p>Add a supplier to start a purchase order.</p>
            )}
          </section>
        </div>
      )}
      {mode === "order" && (
        <section className="panel document-form">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = fields(e.currentTarget);
              save.mutate({
                path: orders,
                body: {
                  supplierId: f.supplierId,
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
              <input name="reference" placeholder="e.g. PO-1042" required maxLength={160} />
            </label>
            <div className="grid">
              <label>
                Supplier
                <select
                  name="supplierId"
                  defaultValue={supplierId || suppliers.data?.[0]?.id}
                >
                  {suppliers.data?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Receiving warehouse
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
            {rows.map((i, index) => (
              <fieldset className="purchase-line" key={i}>
                <legend>Line {index + 1}</legend>
                <div className="purchase-line-fields">
                  <OrderSku items={items} name={"sku" + i} />
                  <label>
                    Ordered (each)
                    <input
                      name={"qty" + i}
                      type="number"
                      min="1"
                      max="2147483647"
                      defaultValue="1"
                      required
                    />
                  </label>
                  <label>
                    Unit price ({org.currency})
                    <input
                      name={"price" + i}
                      type="number"
                      min="0"
                      step=".0001"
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
                    Remove line {index + 1}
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
              <button disabled={save.isPending}>Save order draft</button>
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
      {error && <p role="alert">{error.message}</p>}
    </>
  );
}

function Receive({
  org,
  order,
  done,
}: {
  org: Org;
  order: Order;
  done: () => void;
}) {
  const [requestId] = useState(() => crypto.randomUUID());
  const post = useWrite(org.id, done);
  const today = new Intl.DateTimeFormat("en-CA",{timeZone:org.timezone}).format(new Date());
  const [received,setReceived] = useState(today);
  const [quantities,setQuantities] = useState<Record<string,number>>({});
  const dates = useRead<{skuId:string;kind:"COUNT"|"OPENING";date:string;firstOpen:string}[]>(
    orders+"/"+order.id+"/receipt-dates", org.id
  );
  const limitFor = (line:Line) => dates.data?.find(limit=>limit.skuId===line.sku.id && received && received<limit.firstOpen);
  const open = order.lines.filter((l) => l.outstanding);
  const selected = open.filter(line => quantities[line.id] > 0);
  const blocked = selected.some(line => limitFor(line));
  const canReview = blocked && selected.every(line => {
    const limit = limitFor(line);
    return !limit || (limit.kind === "COUNT" && limit.date === received);
  });
  const canPost = selected.length > 0 && !blocked && !post.isPending;
  return (
    <section className="panel document-form">
      <h2>Receive items</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if ((!canPost && !canReview) || post.isPending) return;
          const f = fields(e.currentTarget);
          post.mutate({
            path: orders + "/" + order.id + (canReview ? "/arrival-reviews" : "/deliveries"),
            body: {
              requestId,
              received: f.received,
              reference: f.reference,
              ...(canReview ? {arrivalTime:f.arrivalTime,evidence:f.evidence} : {}),
              lines: open
                .map((l) => ({
                  lineId: l.id,
                  quantity: Number(f["qty" + l.id]),
                  cost: f["cost" + l.id],
                }))
                .filter((l) => l.quantity > 0),
            },
          }, {onError:()=>{void dates.refetch();}});
        }}
      >
        <div className="grid">
          <label>
            Received date
            <input
              type="date"
              name="received"
              required
              value={received} max={today} onChange={e=>setReceived(e.target.value)}
            />
          </label>
          <label>
            Packing-slip reference
            <input name="reference" maxLength={200} required={canReview} />
          </label>
        </div>
        {open.map((l) => {
          const limit = limitFor(l);
          return (
          <fieldset key={l.id}>
            <legend>
              Line {l.position} · {l.sku.code}
            </legend>
            <small>
              {l.ordered} ordered · {l.received} received · {l.outstanding}{" "}
              outstanding
            </small>
            {limit && <p role="status"><strong>{l.sku.code} at {order.warehouse.name}</strong> · {limit.kind==="COUNT"?"Count":"Opening balance"} dated {limit.date}.
              {" "}{limit.firstOpen>today ? "Ordinary posting is closed today." : "The selected receipt date is closed."} Earliest ordinary receipt date: {limit.firstOpen}.</p>}
            <div className="grid">
              <label>
                Receiving now
                <input
                  type="number"
                  name={"qty" + l.id}
                  min="0"
                  max={l.outstanding}
                  defaultValue="0"
                  onChange={e=>{const value=e.currentTarget.valueAsNumber; setQuantities(q=>({...q,[l.id]:value}));}}
                  required
                />
              </label>
              <label>
                Actual unit cost ({order.currency})
                <input
                  name={"cost" + l.id}
                  type="number"
                  step=".0001"
                  min="0"
                  defaultValue={l.price}
                  required
                />
              </label>
            </div>
          </fieldset>
        );})}
        {canReview && <fieldset>
          <legend>Delivery after the count</legend>
          <p>If this delivery arrived after the count, record the arrival for an Owner or Admin to review. The quantities stay outstanding until approval. If the count already included the goods or the timing is uncertain, the reviewer should reject the request.</p>
          <label>Arrival time ({org.timezone})<input type="time" required name="arrivalTime" /></label>
          <label>How was the arrival verified?<input required maxLength={160} name="evidence" /></label>
        </fieldset>}
        <div className="actions">
          {canReview && <button disabled={post.isPending}>Submit arrival for review</button>}
          <button disabled={!canPost}>Post delivery</button>
          <button className="secondary" type="button" onClick={done}>
            Cancel
          </button>
        </div>
        {dates.error && <p role="status">Date preview unavailable. Posting will check the receipt date.</p>}
        {post.error && (!blocked || canReview) && <p role="alert">{post.error.message}</p>}
      </form>
    </section>
  );
}
const eventNames: Record<string, string> = {
  "arrival.submitted":"Post-count arrival submitted",
  "arrival.approved":"Post-count arrival approved",
  "arrival.rejected":"Post-count arrival rejected",
  "purchase.created": "Draft created",
  "purchase.confirmed": "Order confirmed",
  "purchase.cancelled": "Remainder cancelled",
  "purchase.received": "Delivery posted",
  "purchase.reversed": "Receipt reversed",
};
export function OrderDetail({
  org,
  id,
  manage,
  openReceipt,
  focus,
}: {
  org: Org;
  id: string;
  manage: boolean;
  openReceipt: (id: string) => void;
  focus: { line: string; delivery: string };
}) {
  const path = orders + "/" + id;
  const [decisions, setDecisions] = useState<Record<string,string>>({});
  const detail = useRead<Detail>(path, org.id);
  const [mode, setMode] = useState<"view" | "receive" | "cancel">("view");
  const write = useWrite(org.id, () => setMode("view"));
  const o = detail.data;
  if (!o) return <p>{detail.error?.message || "Loading purchase order…"}</p>;
  return (
    <>
      <div className="heading">
        <h1>Purchase order {o.reference}</h1>
        <span className="status">{o.status}</span>
      </div>
      <section className="panel">
        <div className="heading">
          <h2>{o.supplier.name}</h2>
          <span>
            {o.warehouse.name} · {o.currency}
          </span>
        </div>
        <table>
          <thead>
            <tr>
              {[
                "Line",
                "SKU",
                "Unit price",
                "Ordered",
                "Received",
                "Cancelled",
                "Outstanding",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {o.lines.map((l) => (
              <tr
                key={l.id}
                className={l.id === focus.line ? "purchase-focus" : ""}
              >
                <td>{l.position}</td>
                <td>{l.sku.code}</td>
                <td>{l.price}</td>
                <td>{l.ordered}</td>
                <td>{l.received}</td>
                <td>{l.cancelled}</td>
                <td>
                  <strong>{l.outstanding}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {mode === "view" && o.status !== "Closed" && (
          <div className="actions purchase-actions">
            {manage && o.status === "Draft" && (
              <button
                disabled={write.isPending}
                onClick={() => write.mutate({ path: path + "/confirm" })}
              >
                Confirm order
              </button>
            )}
            {o.status !== "Draft" && (
              <button onClick={() => setMode("receive")}>Receive items</button>
            )}
            {manage && (
              <button className="secondary" onClick={() => setMode("cancel")}>
                Cancel outstanding
              </button>
            )}
          </div>
        )}
      </section>
      {mode === "receive" && (
        <Receive org={org} order={o} done={() => setMode("view")} />
      )}
      {mode === "cancel" && (
        <section className="panel">
          <form
            key={o.revision}
            onSubmit={(e) => {
              e.preventDefault();
              write.mutate({
                path: path + "/cancel",
                body: {
                  revision: o.revision,
                  reason: fields(e.currentTarget).reason,
                },
              });
            }}
          >
            <label>
              Reason for cancelling all outstanding units
              <input required maxLength={160} name="reason" />
            </label>
            <div className="actions">
              <button disabled={write.isPending}>Confirm cancellation</button>
              <button
                className="secondary"
                type="button"
                onClick={() => setMode("view")}
              >
                Back to order
              </button>
            </div>
          </form>
        </section>
      )}
      {write.error && <p role="alert">{write.error.message}</p>}
      {o.arrivalReviews.map(review => <section className="panel document-form" key={review.id}>
        <h2>Post-count arrival · {review.reference}</h2>
        <p>{review.effective.slice(0,10)} at {review.arrivalTime} ({org.timezone}) · {review.decision ?? "Awaiting review"}</p>
        <p>{review.evidence}</p>
        {review.lines.map(item => <p key={item.lineId}>{o.lines.find(l=>l.id===item.lineId)?.sku.code} · {item.quantity} each at {o.currency} {item.cost}{item.countId && " · counted on arrival date"}</p>)}
        {review.reason && <p>{review.reason}</p>}
        {manage && !review.decision && <form onSubmit={e=>{
          e.preventDefault();
          const f = fields(e.currentTarget);
          write.mutate({path:path+"/arrival-reviews/"+review.id+"/decision",
            body:{decision:f.decision,reason:f.reason,excludedFromCount:f.excludedFromCount==="on"}});
        }}>
          <label>Decision<select name="decision" required value={decisions[review.id] || ""} onChange={e=>setDecisions({...decisions,[review.id]:e.target.value})}>
            <option value="" disabled>Select a decision</option>
            <option value="approved">Approve and post delivery</option>
            <option value="rejected">Reject this arrival</option>
          </select></label>
          {decisions[review.id] === "approved" && <label className="arrival-attestation"><input type="checkbox" name="excludedFromCount" required /> I verified that the goods arrived after the count and were excluded from it.</label>}
          <label>Reason for decision<input required maxLength={160} name="reason" /></label>
          <button disabled={write.isPending}>Record decision</button>
        </form>}
      </section>)}
      {o.deliveries.length > 0 && (
        <section className="panel">
          <h2>Deliveries</h2>
          {o.deliveries.map((d) => (
            <div key={d.id}>
              <p>
                <strong>{d.reference || d.id}</strong> ·{" "}
                {d.effective.slice(0, 10)}
              </p>
              {d.receipts.map((r) => {
                const line = o.lines.find((l) => l.id === r.lineId)!;
                return (
                  <div
                    className={
                      "row document-row " +
                      (line.id === focus.line && d.id === focus.delivery
                        ? "purchase-focus"
                        : "")
                    }
                    key={r.receiptId}
                  >
                    <span>
                      Line {line.position} · {line.sku.code}
                    </span>
                    <span>
                      {r.receipt.quantity} {line.unit} · {o.currency}{" "}
                      {r.receipt.cost}
                      {r.receipt.movement.reversal ? " · Reversed" : ""}
                    </span>
                    <button
                      className="link"
                      onClick={() => openReceipt(r.receiptId)}
                    >
                      View receipt
                    </button>
                  </div>
                );
              })}
            </div>
          ))}
        </section>
      )}
      <section className="panel">
        <h2>Order history</h2>
        {o.events.map((e) => (
          <div className="row audit-event" key={e.id}>
            <strong>
              {eventNames[e.action]}
              {e.changes?.[0]?.reference && " · " + e.changes[0].reference}
              {e.changes?.[0]?.reason && " · " + e.changes[0].reason}
            </strong>
            <span>{e.actor.name}</span>
            <time>
              {new Date(e.at).toLocaleString(undefined, {
                timeZone: org.timezone,
              })}
            </time>
          </div>
        ))}
      </section>
    </>
  );
}
