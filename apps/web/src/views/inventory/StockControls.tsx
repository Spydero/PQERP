import { useState } from "react";
import { api, fields, useRead, useWrite, type Org, type Stock, type Warehouse } from "../../lib/api";

import {returnNames} from "../returns/Returns";
export const entryNames = { OPENING: "Opening balance", COUNT: "Physical count", ADJUSTMENT: "Stock adjustment", REVERSAL: "Reversal" };
export const allEntryNames:{[key:string]:string}={...entryNames,...returnNames};
type Kind = keyof typeof entryNames;
export type Source = { receiptId: string | null; issueId: string | null; transferId: string | null; entryId: string | null };
type Entry = {
  goodsReturn?:{source:Source}|null;
  id: string; skuId: string; warehouseId: string; kind: Kind; quantity: number; unit: string;
  warehouse: Warehouse; sku: { code: string }; expected: string | null; effective: string; at: string;
  reason: string; unitCost: string | null; currency: string | null; actorId: string;
  movements: { id: string; warehouse: Warehouse; quantity: number; original: Source | null }[];
};
type FormProps = {
  org: Org; skuId: string; warehouse: Warehouse; kind: Kind; movement?: Stock["movements"][number];
  finish: (id: string) => void; cancel: () => void;
};

export function EntryForm({ org, skuId, warehouse, kind, movement, finish, cancel }: FormProps) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: org.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const [reviewed, setReviewed] = useState<{ body: Record<string, unknown>; expected?: number; delta: number }>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const post = useWrite<Entry>(org.id, entry => finish(entry.id));
  return <section className="panel"><h2>{entryNames[kind]} · {warehouse.name}</h2>
    <form onSubmit={async event => {
      event.preventDefault();
      if (reviewed) {
        post.mutate({ path: "inventory/entries", body: reviewed.body });
        return;
      }
      const values = fields(event.currentTarget);
      const base = { skuId, warehouseId: warehouse.id, effective: values.effective };
      const body: Record<string, unknown> = { ...base, kind, reason: values.reason, requestId: crypto.randomUUID() };
      setLoading(true); setError("");
      try {
        let delta = Number(values.quantity), expected;
        if (kind === "REVERSAL" && movement) {
          body.movementId = movement.id;
          delta = -movement.quantity;
        } else {
          body.quantity = delta;
          if (kind === "OPENING") body.unitCost = values.unitCost;
          if (kind === "COUNT") {
            const preview = await api<{ expected: number; version: string }>("inventory/entries/preview?" + new URLSearchParams(base), org.id);
            expected = preview.expected;
            delta -= expected;
            body.version = preview.version;
          }
        }
        setReviewed({ body, expected, delta });
      } catch (e) { setError(e instanceof Error ? e.message : "Review failed."); }
      finally { setLoading(false); }
    }}>
      <fieldset disabled={!!reviewed || loading}>
        <label>Effective date<input type="date" name="effective" max={today} defaultValue={today} required /></label>
        {kind !== "REVERSAL" && <label>{kind === "COUNT" ? "Observed closing quantity" : kind === "ADJUSTMENT" ? "Signed adjustment quantity" : "Opening quantity"}
          <input type="number" step="1" min={kind === "ADJUSTMENT" ? -2147483647 : 0} max={2147483647} name="quantity" required /></label>}
        {kind === "OPENING" && <label>Opening unit cost ({org.currency})<input name="unitCost" type="number" min="0" step=".0001" required /></label>}
        <label>{kind === "OPENING" ? "Approved opening record reference" : "Reason"}<input name="reason" maxLength={160} required /></label>
      </fieldset>
      {reviewed && <p>{reviewed.expected !== undefined && `Expected closing stock: ${reviewed.expected}. `}Stock change here: {reviewed.delta > 0 ? "+" : ""}{reviewed.delta}. {movement?.transferId && "Both transfer movements will be reversed together."}</p>}
      {reviewed && kind === "COUNT" && <p>Posting this end-of-day count closes stock movements for this SKU at {warehouse.name} through {String(reviewed.body.effective)}. Post the day’s receipts, issues and transfers first.</p>}
      <div className="actions">
        <button disabled={loading || post.isPending}>{reviewed ? "Post " + entryNames[kind].toLowerCase() : "Review entry"}</button>
        {reviewed && <button type="button" className="secondary" disabled={post.isPending} onClick={() => { setReviewed(undefined); post.reset(); }}>Review again</button>}
        <button type="button" className="secondary" disabled={post.isPending} onClick={cancel}>Cancel</button>
      </div>
      {(error || post.error) && <p role="alert">{error || post.error?.message}</p>}
    </form>
  </section>;
}

export function EntryHistory({ org, skuId, warehouseId, cutoff, selected, select, openSource }: {
  org: Org; skuId: string; warehouseId: string; cutoff: string; selected: string; select: (id: string) => void; openSource: (source: Source) => void;
}) {
  const query = useRead<Entry[]>("inventory/entries?" + new URLSearchParams({ skuId, warehouseId }), org.id, !!skuId);
  const rows = query.data?.filter(e => !cutoff || e.effective.slice(0,10) <= cutoff);
  const entry = query.data?.find(e => e.id === selected);
  if (query.error) return <section className="panel"><p role="alert">Couldn’t load stock entry history. {query.error.message}</p>
    <button className="secondary" disabled={query.isFetching} onClick={() => query.refetch()}>Retry entry history</button></section>;
  if (!rows?.length && !entry) return null;
  return <section className="panel"><h2>Stock control history</h2>
    {rows?.map(e => <div className="row" key={e.id}><button className="link" onClick={() => select(e.id)}>{allEntryNames[e.kind]} · {e.reason}</button><span>{e.effective.slice(0,10)}</span></div>)}
    {entry && <article><h2>{allEntryNames[entry.kind]}</h2><dl>
      {Object.entries({ Document: entry.id, SKU: entry.sku.code, Warehouse: entry.warehouse.name, Date: entry.effective.slice(0,10),
        Quantity: entry.quantity + " " + entry.unit, ...(entry.expected !== null && { Expected: entry.expected }),
        ...(entry.unitCost !== null && { "Unit cost": entry.currency + " " + entry.unitCost }),
        Reason: entry.reason, "Posted by": entry.actorId, "Posted at": new Date(entry.at).toLocaleString(undefined, { timeZone: org.timezone }),
      }).map(([k,v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
    </dl>{entry.goodsReturn && <button className="link" onClick={()=>openSource(entry.goodsReturn!.source)}>View return and original line</button>}{entry.movements.map(m => <div className="row" key={m.id}>{m.warehouse.name} · {m.quantity > 0 ? "+" : ""}{m.quantity}
      {m.original && <button className="link" onClick={() => openSource(m.original!)}>Open original document</button>}</div>)}
    <button className="secondary" onClick={() => select("")}>Close details</button></article>}
  </section>;
}
