import {LinkedFinance} from "../finance/Linked";
import {Returns} from "../returns/Returns";
import { CancelDraft } from "./CancelDraft";
import { useState } from "react";
import {
  fields,
  useRead,
  useWrite,
  type Org,
  type Sku,
  type Receipt,
} from "../../lib/api";
export function ReceiptForm({
  org,
  items,
  sku,
  existing,
  warehouseId = org.warehouses[0].id,
  open,
}: {
  org: Org;
  items: Sku[];
  sku: string;
  existing?: Receipt;
  warehouseId?: string;
  open: (id: string) => void;
}) {
  const save = useWrite<Receipt>(org.id, (v) => open(v.id));
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: org.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return (
    <section className="panel document-form">
      {existing && <h1>Edit receipt draft</h1>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = fields(e.currentTarget);
          save.mutate({
            path: "inventory/receipts" + (existing ? "/" + existing.id : ""),
            method: existing ? "PUT" : "POST",
            body: {
              ...data,
              quantity: Number(data.quantity),
              revision: existing?.revision,
            },
          });
        }}
      >
        <div className="grid">
          <label>
            Receiving warehouse
            <select name="warehouseId" defaultValue={existing?.warehouseId ?? warehouseId} required>
              {org.warehouses.filter(w => w.active).map(w => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </label>
          <label>
            SKU
            <select name="skuId" defaultValue={existing?.skuId || sku} required>
              {items.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.product.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid">
          <label>
            Quantity (each)
            <input
              type="number"
              min="1"
              step="1"
              name="quantity"
              defaultValue={existing?.quantity}
              required
            />
          </label>
          <label>
            Unit inventory cost ({org.currency})
            <input
              type="number"
              step="0.0001"
              min="0"
              name="cost"
              defaultValue={existing?.cost}
              required
            />
            <small>Exclude recoverable tax. Include attributable tax you cannot recover.</small>
          </label>
        </div>
        <div className="grid">
          <label>
            Received date
            <input
              type="date"
              name="received"
              defaultValue={existing?.received.slice(0, 10) || date}
              max={date}
              required
            />
          </label>
          <label>
            Packing-slip reference (optional)
            <input name="reference" defaultValue={existing?.reference} />
          </label>
        </div>
        <button disabled={save.isPending}>Save draft</button>
      </form>
      <p role="alert">{save.error?.message}</p>
    </section>
  );
}
export function Receipts({
  org,
  open,
  create,
}: {
  org: Org;
  open: (id: string) => void;
  create?: () => void;
}) {
  const list = useRead<Receipt[]>("inventory/receipts", org.id);
  return (
    <>
      <div className="heading">
        <h1>Receipts</h1>
        {create && <button onClick={create}>Receive stock</button>}
      </div>
      <section className="panel">
        {list.isPending && <p>Loading receipts…</p>}
        {list.data?.map((r) => (
          <div className="row document-row" key={r.id}>
            <button className="link" onClick={() => open(r.id)}>
              {r.reference || r.id}
            </button>
            <span>
              {r.sku.code} · {r.quantity} each
            </span>
            <span>{r.cancelledAt ? "Cancelled" : r.postedAt ? "Posted" : "Draft"}</span>
          </div>
        ))}
        {list.data?.length === 0 && <p>No receipts yet.</p>}
        <p role="alert">{list.error?.message}</p>
      </section>
    </>
  );
}
export function ReceiptDetail({ canDraft, canPost, openFinance,manage,returnRights, openOrder,
  org,
  id,
  items,
  viewStock,
}: {
  openFinance:(id:string)=>void;
  canDraft: boolean;
  canPost: boolean;
  manage: boolean;
  returnRights?: string[];
  openOrder:(id:string,line:string,delivery:string)=>void;
  org: Org;
  id: string;
  items: Sku[];
  viewStock: (sku: string, warehouseId: string) => void;
}) {
  const path = "inventory/receipts/" + id;
  const detail = useRead<Receipt>(path, org.id);
  const [editing, setEditing] = useState<Receipt | null>(null);
  const post = useWrite(org.id);
  const r = detail.data;
  if (!r) return <p>{detail.error?.message || "Loading receipt…"}</p>;
  if (editing)
    return (
      <ReceiptForm
        org={org}
        items={items}
        sku={r.skuId}
        existing={editing}
        open={() => setEditing(null)}
      />
    );
  return (
    <>
      <h1>Receipt</h1>
      <section className="panel">
        <div className="heading">
          <h2>{r.sku.product.name}</h2>
          <span className="status">{r.cancelledAt ? "Cancelled" : r.postedAt ? "Posted" : "Draft"}</span>
        </div>
        <dl>
          {Object.entries({
            "Receipt ID": r.id,
            Warehouse: org.warehouses.find((w) => w.id === r.warehouseId)?.name,
            SKU: r.sku.code,
            Quantity: r.quantity + " " + r.unit,
            "Unit inventory cost": r.currency + " " + r.cost,
            Received: r.received.slice(0, 10),
            "Packing slip": r.reference || "—",
          }).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {r.purchase && <p><button className="link" onClick={()=>openOrder(r.purchase!.orderId,r.purchase!.lineId,r.purchase!.deliveryId)}>
          View delivery {r.purchase.delivery.reference || r.purchase.deliveryId} · Order line {r.purchase.line.position}
        </button></p>}
        {r.cancelledAt || r.postedAt ? (
          <button className="secondary" onClick={() => viewStock(r.skuId, r.warehouseId)}>
            View stock movements
          </button>
        ) : (
          <div className="actions">
            {canPost && <button
              disabled={post.isPending}
              onClick={() =>
                post.mutate({
                  path: path + "/post",
                  body: { revision: r.revision },
                })
              }
            >
              Post receipt
            </button>}
            {canDraft && <button className="secondary" onClick={() => setEditing(r)}>
              Edit draft
            </button>}
          </div>
        )}
        {manage && !r.postedAt && !r.cancelledAt && (
          <div className="receipt-cancellation">
            <CancelDraft orgId={org.id} path={path} revision={r.revision} />
          </div>
        )}
        {post.error && (
          <p role="alert">
            {post.error.message}{" "}
            <button
              className="link"
              onClick={() => {
                detail.refetch();
                post.reset();
              }}
            >
              Reload receipt
            </button>
          </p>
        )}
      </section>
      {r.purchase && r.movement && <Returns rights={returnRights} org={org} sourceId={r.movement.id} customer={false} manage={manage} date={r.received}/>}
      <LinkedFinance org={org.id} id={id} open={openFinance}/>
      <section className="panel">
        <h2>Audit history</h2>
        {r.events.map((event) => (
          <div className="row audit-event" key={event.id}>
            <div>
              <strong>
                {event.action.endsWith(".cancelled") ? "Draft cancelled" : event.action === "receipt.edited"
                  ? "Draft edited"
                  : event.action === "receipt.created"
                    ? "Draft created"
                    : "Receipt posted"}
              </strong>
              {event.changes?.map((change) => (
                <div key={change.field}>
                  {change.field}: {change.before || "—"} → {change.after || "—"}
                </div>
              ))}
            </div>
            <span>{event.actor.name}</span>
            <time dateTime={event.at}>
              {new Date(event.at).toLocaleString(undefined, {
                timeZone: org.timezone,
                timeZoneName: "short",
              })}
            </time>
          </div>
        ))}
        {!r.events.length && (
          <p>No audit events recorded for this receipt yet.</p>
        )}
      </section>
    </>
  );
}
