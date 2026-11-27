import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRead, useWrite, type Org, type Warehouse } from "../../lib/api";

import { Icon } from "../workspace/Icon";

type RenameEvent = {
  id: string; at: string; actor: { name: string }; changes: { before: string; after: string }[];
};

function ManageWarehouse({ org, warehouse, close }: { org: Org; warehouse: Warehouse; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(warehouse.name);
  const path = "organizations/warehouses/" + warehouse.id;
  const history = useRead<RenameEvent[]>(path + "/renames", org.id);
  const status = useWrite(org.id, close);
  const rename = useWrite(org.id, close);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return <dialog className="warehouse-dialog" ref={dialog} onCancel={(event) => { if (rename.isPending) event.preventDefault(); }} onClose={close} aria-labelledby="manage-title">
    <h2 id="manage-title">Manage warehouse</h2>
    <form onSubmit={(event) => {
      event.preventDefault();
      rename.mutate({ path, method: "PATCH", body: { name, previousName: warehouse.name } });
    }}>
      <label>Warehouse name<input autoFocus required maxLength={160} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <div className="actions">
        <button disabled={rename.isPending || !name.trim() || name.trim() === warehouse.name}>Save name</button>
        <button type="button" disabled={rename.isPending} className="secondary" onClick={() => dialog.current?.close()}>Cancel</button>
      </div>
      {rename.error && <p role="alert">{rename.error.message}</p>}
    </form>
    <section>
      <button className="secondary" disabled={status.isPending || rename.isPending} onClick={() => {
        if (window.confirm(`${warehouse.active ? "Deactivate" : "Reactivate"} ${warehouse.name}?`))
          status.mutate({ path: path + "/status", method: "PUT", body: { active: !warehouse.active } });
      }}>{warehouse.active ? "Deactivate warehouse" : "Reactivate warehouse"}</button>
      {status.error && <p role="alert">{status.error.message}</p>}
    </section>
    {history.error && <p role="alert">{history.error.message}</p>}
    {!!history.data?.length && <section><h2>Name history</h2>{history.data.map((event) =>
      <div className="row" key={event.id}>
        <strong>{event.changes[0].before} → {event.changes[0].after}</strong>
        <small>{event.actor.name} · {new Date(event.at).toLocaleString(undefined, { timeZone: org.timezone, timeZoneName: "short" })}</small>
      </div>
    )}</section>}
  </dialog>;
}

export function Warehouses({ org, viewStock }: { org: Org; viewStock: (id: string) => void }) {
  const cache = useQueryClient();
  const [name, setName] = useState("");
  const [inactive, setInactive] = useState(false);
  const locations = org.warehouses.filter(w => w.active !== inactive);
  const [managed, setManaged] = useState<Warehouse>();
  const add = useWrite(org.id, async () => {
    await cache.invalidateQueries({ queryKey: ["", "organizations"] });
    setName("");
  });
  return <>
    <h1>Warehouses</h1>
    {managed && <ManageWarehouse org={org} warehouse={managed} close={() => { setManaged(undefined); void cache.invalidateQueries({ queryKey: ["", "organizations"] }); }} />}
    <div className="warehouse-layout">
    <section className="panel directory">
      <div className="directory-heading"><h2>Locations</h2><span className="count">{locations.length}</span><select aria-label="Warehouse status" value={inactive ? "inactive" : "active"} onChange={e => setInactive(e.target.value === "inactive")}><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
      <ul className="locations">{locations.map((w) => (
        <li key={w.id}>
          <span className="warehouse-icon"><Icon name="Warehouses" /></span>
          <strong>{w.name}</strong>
          <button className="stock-link" aria-label={`View stock at ${w.name}`} onClick={() => viewStock(w.id)}>View stock <Icon name="Forward" /></button>
          <button className="manage-warehouse" title="Manage warehouse" aria-label={`Manage warehouse ${w.name}`} onClick={() => setManaged(w)}>⋯</button>
        </li>
      ))}</ul>
    </section>
    <section className="panel warehouse-form">
      <h2>New warehouse</h2>
      <form onSubmit={(event) => {
        event.preventDefault();
        add.mutate({ path: "organizations/warehouses", body: { name } });
      }}>
        <label>Warehouse name<input placeholder="e.g. Showroom" required maxLength={160} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <button disabled={add.isPending}><Icon name="Plus" />Add warehouse</button>
        {add.error && <p role="alert">{add.error.message}</p>}
      </form>
    </section>
    </div>
  </>;
}
