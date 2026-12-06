import { CancelDraft } from "./CancelDraft";
import { useState } from "react";
import {
  fields, useRead, useWrite,
  type Transfer, type Org, type Sku,
} from "../../lib/api";

export function Transfers({ org, open, create, canCreate }: {
  org: Org;
  open: (id: string) => void;
  create: () => void;
  canCreate: boolean;
}) {
  const list = useRead<Transfer[]>("inventory/transfers", org.id);
  return (
    <>
      <div className="heading">
        <h1>Stock transfers</h1>
        {canCreate && <button onClick={create}>Transfer stock</button>}
      </div>
      <section className="panel">
        {org.warehouses.filter(w => w.active).length < 2 && <p>An Owner or Admin can add a second warehouse under Warehouses.</p>}
        {list.isPending && <p>Loading stock transfers…</p>}
        {list.error && <p role="alert">{list.error.message}</p>}
        {list.data?.length === 0 && <p>No stock transfers yet.</p>}
        {list.data?.map((transfer) => (
          <div className="row document-row" key={transfer.id}>
            <button className="link" onClick={() => open(transfer.id)}>
              {transfer.sku.code} · {transfer.quantity} {transfer.unit} · {transfer.source.name} → {transfer.destination.name}
            </button>
            <span>{transfer.transferred.slice(0, 10)}</span>
            <span>{transfer.cancelledAt ? "Cancelled" : transfer.postedAt ? "Posted" : "Draft"}</span>
          </div>
        ))}
      </section>
    </>
  );
}

export function TransferForm({ org, items, skuId, warehouseId, existing, open, cancel }: {
  org: Org;
  items: Sku[];
  skuId: string;
  warehouseId: string;
  existing?: Transfer;
  open: (id: string) => void;
  cancel: () => void;
}) {
  const path = "inventory/transfers" + (existing ? "/" + existing.id : "");
  const save = useWrite<Transfer>(org.id, (transfer) => open(transfer.id));
  const [sourceId, setSourceId] = useState(existing?.sourceId ?? warehouseId);
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: org.timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());

  return (
    <>
      <h1>{existing ? "Edit transfer draft" : "Transfer stock"}</h1>
      <section className="panel document-form">
        <form onSubmit={(event) => {
          event.preventDefault();
          const data = fields(event.currentTarget);
          save.mutate({
            path,
            method: existing ? "PUT" : "POST",
            body: { ...data, quantity: Number(data.quantity), revision: existing?.revision },
          });
        }}>
          <div className="grid">
            <label>
              From warehouse
              <select name="sourceId" value={sourceId} onChange={(event) => setSourceId(event.target.value)} required>
                {org.warehouses.filter(w => w.active).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </label>
            <label>
              To warehouse
              <select key={sourceId} name="destinationId" defaultValue={existing?.destinationId} required>
                {org.warehouses.filter((w) => w.active && w.id !== sourceId).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </label>
          </div>
          <label>
            SKU
            <select name="skuId" defaultValue={existing?.skuId ?? skuId} required>
              {items.map((sku) => <option key={sku.id} value={sku.id}>{sku.code} · {sku.product.name} ({sku.unit})</option>)}
            </select>
          </label>
          <div className="grid">
            <label>
              Quantity
              <input name="quantity" type="number" min={1} max={2147483647} step={1} defaultValue={existing?.quantity} required />
            </label>
            <label>
              Transfer date
              <input name="transferred" type="date" defaultValue={existing?.transferred.slice(0, 10) ?? today} max={today} required />
            </label>
          </div>
          <div className="actions">
            <button disabled={save.isPending}>Save draft</button>
            <button type="button" className="secondary" onClick={cancel} disabled={save.isPending}>Cancel</button>
          </div>
          {save.error && <p role="alert">{save.error.message}</p>}
        </form>
      </section>
    </>
  );
}

export function TransferDetail({ canDraft, canPost, manage, org, id, items, viewStock }: {
  canDraft: boolean;
  canPost: boolean;
  manage: boolean;
  org: Org;
  id: string;
  items: Sku[];
  viewStock: (skuId: string, warehouseId: string) => void;
}) {
  const path = "inventory/transfers/" + id;
  const query = useRead<Transfer>(path, org.id);
  const post = useWrite<Transfer>(org.id);
  const [editing, setEditing] = useState<Transfer>();
  if (query.error) return <p role="alert">{query.error.message}</p>;
  if (!query.data) return <p>Loading stock transfer…</p>;
  const transfer = query.data;
  if (editing) {
    return <TransferForm org={org} items={items} skuId={transfer.skuId} warehouseId={transfer.sourceId}
      existing={editing} open={() => setEditing(undefined)} cancel={() => setEditing(undefined)} />;
  }
  return (
    <>
      <div className="heading">
        <h1>Stock transfer</h1>
        <span className="status">{transfer.cancelledAt ? "Cancelled" : transfer.postedAt ? "Posted" : "Draft"}</span>
      </div>
      <section className="panel">
        <dl>
          <div><dt>Transfer ID</dt><dd>{transfer.id}</dd></div>
          <div><dt>From warehouse</dt><dd>{transfer.source.name}</dd></div>
          <div><dt>To warehouse</dt><dd>{transfer.destination.name}</dd></div>
          <div><dt>SKU</dt><dd>{transfer.sku.code}</dd></div>
          <div><dt>Quantity</dt><dd>{transfer.quantity} {transfer.unit}</dd></div>
          <div><dt>Transfer date</dt><dd>{transfer.transferred.slice(0, 10)}</dd></div>
        </dl>
        <div className="actions">
          {!transfer.cancelledAt && !transfer.postedAt && <>
            {canPost && <button disabled={post.isPending} onClick={() => post.mutate({ path: path + "/post", body: { revision: transfer.revision } })}>Post transfer</button>}
            {canDraft && <button className="secondary" disabled={post.isPending} onClick={() => { post.reset(); setEditing(transfer); }}>Edit draft</button>}
          </>}
          <button className="secondary" onClick={() => viewStock(transfer.skuId, transfer.sourceId)}>View source movements</button>
          <button className="secondary" onClick={() => viewStock(transfer.skuId, transfer.destinationId)}>View destination movements</button>
          {manage && !transfer.postedAt && !transfer.cancelledAt && <CancelDraft orgId={org.id} path={path} revision={transfer.revision} />}
        {post.error && <button className="secondary" onClick={() => { post.reset(); void query.refetch(); }}>Reload transfer</button>}
        </div>
        {post.error && <p role="alert">{post.error.message}</p>}
      </section>
      <section className="panel">
        <h2>Audit history</h2>
        {transfer.events.map((event) => (
          <div className="row audit-event" key={event.id}>
            <div>
              <strong>{event.action.endsWith(".cancelled") ? "Draft cancelled" : event.action === "transfer.posted" ? "Transfer posted" : event.action === "transfer.edited" ? "Draft edited" : "Draft created"}</strong>
              {event.changes?.map(({ field, before, after }) => (
                <div key={field}>
                  {field}: {before}
                  {" → "}
                  {after}
                </div>
              ))}
            </div>
            <span>{event.actor.name}</span>
            <time dateTime={event.at}>{new Date(event.at).toLocaleString(undefined, { timeZone: org.timezone, timeZoneName: "short" })}</time>
          </div>
        ))}
      </section>
    </>
  );
}
