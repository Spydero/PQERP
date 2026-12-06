import {LinkedFinance} from "../finance/Linked";
import {Returns} from "../returns/Returns";
import { CancelDraft } from "./CancelDraft";
import { useState } from "react";
import {
  fields, issueReasons, useRead, useWrite,
  type Issue, type IssueReason, type Org, type Sku,
} from "../../lib/api";

export function Issues({ org, open, create, canCreate }: {
  org: Org;
  open: (id: string) => void;
  create: () => void;
  canCreate: boolean;
}) {
  const list = useRead<Issue[]>("inventory/issues", org.id);
  return (
    <>
      <div className="heading">
        <h1>Stock issues</h1>
        {canCreate && <button onClick={create}>Issue stock</button>}
      </div>
      <section className="panel">
        {list.isPending && <p>Loading stock issues…</p>}
        {list.error && <p role="alert">{list.error.message}</p>}
        {list.data?.length === 0 && <p>No stock issues yet.</p>}
        {list.data?.map((issue) => (
          <div className="row document-row" key={issue.id}>
            <button className="link" onClick={() => open(issue.id)}>
              {issue.sku.code} · {issue.quantity} {issue.unit} · {issueReasons[issue.reason]}
            </button>
            <span>{issue.issued.slice(0, 10)}</span>
            <span>{issue.cancelledAt ? "Cancelled" : issue.postedAt ? "Posted" : "Draft"}</span>
          </div>
        ))}
      </section>
    </>
  );
}

export function IssueForm({ org, items, skuId, warehouseId, existing, open, cancel }: {
  org: Org;
  items: Sku[];
  skuId: string;
  warehouseId: string;
  existing?: Issue;
  open: (id: string) => void;
  cancel: () => void;
}) {
  const path = "inventory/issues" + (existing ? "/" + existing.id : "");
  const save = useWrite<Issue>(org.id, (issue) => open(issue.id));
  const [reason, setReason] = useState<IssueReason | "">(existing?.reason ?? "");
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: org.timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());

  return (
    <>
      <h1>{existing ? "Edit issue draft" : "Issue stock"}</h1>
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
              Warehouse
              <select name="warehouseId" defaultValue={existing?.warehouseId ?? warehouseId} required>
                {org.warehouses.filter(w => w.active).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </label>
            <label>
              SKU
              <select name="skuId" defaultValue={existing?.skuId ?? skuId} required>
                {items.map((sku) => <option key={sku.id} value={sku.id}>{sku.code} · {sku.product.name} ({sku.unit})</option>)}
              </select>
            </label>
          </div>
          <div className="grid">
            <label>
              Quantity
              <input name="quantity" type="number" min={1} max={2147483647} step={1} defaultValue={existing?.quantity} required />
            </label>
            <label>
              Issue date
              <input name="issued" type="date" defaultValue={existing?.issued.slice(0, 10) ?? today} max={today} required />
            </label>
          </div>
          <div className="field">
            <label htmlFor="issue-reason">Reason</label>
            <select id="issue-reason" name="reason" value={reason} onChange={(e) => setReason(e.target.value as IssueReason | "")} required>
              <option value="">Select a reason</option>
              {Object.entries(issueReasons).filter(([key])=>key!=="CUSTOMER_SHIPMENT").map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <label>
            Note {reason === "OTHER" ? "(required)" : "(optional)"}
            <input name="note" defaultValue={existing?.note} maxLength={200} required={reason === "OTHER"} />
          </label>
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

export function IssueDetail({ canDraft, canPost, openFinance,manage,returnRights, org, id, items, viewStock, openSale }: {
  openSale:(id:string)=>void;
  openFinance:(id:string)=>void;
  canDraft: boolean;
  canPost: boolean;
  manage: boolean;
  returnRights?: string[];
  org: Org;
  id: string;
  items: Sku[];
  viewStock: (skuId: string, warehouseId: string) => void;
}) {
  const path = "inventory/issues/" + id;
  const query = useRead<Issue>(path, org.id);
  const post = useWrite<Issue>(org.id);
  const [editing, setEditing] = useState<Issue>();
  if (query.error) return <p role="alert">{query.error.message}</p>;
  if (!query.data) return <p>Loading stock issue…</p>;
  const issue = query.data;
  if (editing) {
    return <IssueForm org={org} items={items} skuId={issue.skuId} warehouseId={issue.warehouseId}
      existing={editing} open={() => setEditing(undefined)} cancel={() => setEditing(undefined)} />;
  }
  return (
    <>
      <div className="heading">
        <h1>Stock issue</h1>
        <span className="status">{issue.cancelledAt ? "Cancelled" : issue.postedAt ? "Posted" : "Draft"}</span>
      </div>
      <section className="panel">
        <dl>
          <div><dt>Issue ID</dt><dd>{issue.id}</dd></div>
          <div><dt>Warehouse</dt><dd>{issue.warehouse.name}</dd></div>
          <div><dt>SKU</dt><dd>{issue.sku.code}</dd></div>
          <div><dt>Quantity</dt><dd>{issue.quantity} {issue.unit}</dd></div>
          <div><dt>Issue date</dt><dd>{issue.issued.slice(0, 10)}</dd></div>
          <div><dt>Reason</dt><dd>{issueReasons[issue.reason]}</dd></div>
          {issue.shipment && <div><dt>Sales order</dt><dd><button className="link" onClick={()=>openSale(issue.shipment!.orderId)}>{issue.shipment.line.order.reference} · line {issue.shipment.line.position}</button></dd></div>}
          {issue.note && <div><dt>Note</dt><dd>{issue.note}</dd></div>}
        </dl>
        <div className="actions">
          {!issue.cancelledAt && !issue.postedAt && <>
            {canPost && <button disabled={post.isPending} onClick={() => post.mutate({ path: path + "/post", body: { revision: issue.revision } })}>Post issue</button>}
            {canDraft && <button className="secondary" disabled={post.isPending} onClick={() => { post.reset(); setEditing(issue); }}>Edit draft</button>}
          </>}
          <button className="secondary" onClick={() => viewStock(issue.skuId, issue.warehouseId)}>View stock movements</button>
          {manage && !issue.postedAt && !issue.cancelledAt && <CancelDraft orgId={org.id} path={path} revision={issue.revision} />}
        {post.error && <button className="secondary" onClick={() => { post.reset(); void query.refetch(); }}>Reload issue</button>}
        </div>
        {post.error && <p role="alert">{post.error.message}</p>}
      </section>
      {issue.shipment && issue.movement && <Returns rights={returnRights} org={org} sourceId={issue.movement.id} customer={true} manage={manage} date={issue.issued}/>}
      <LinkedFinance org={org.id} id={id} open={openFinance}/>
      <section className="panel">
        <h2>Audit history</h2>
        {issue.events.map((event) => (
          <div className="row audit-event" key={event.id}>
            <div>
              <strong>{event.action.endsWith(".cancelled") ? "Draft cancelled" : event.action === "issue.posted" ? "Issue posted" : event.action === "issue.edited" ? "Draft edited" : "Draft created"}</strong>
              {event.changes?.map(({ field, before, after }) => (
                <div key={field}>
                  {field}: {field === "Reason" ? issueReasons[before as IssueReason] : before || "—"}
                  {" → "}
                  {field === "Reason" ? issueReasons[after as IssueReason] : after || "—"}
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
