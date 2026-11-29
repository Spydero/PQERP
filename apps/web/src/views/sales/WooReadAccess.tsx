import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, fields, useRead, type Org } from "../../lib/api";
import styles from "./Intake.module.css";

type Settings = { url: string; warehouseId: string | null };

export function WooReadAccess({org, connectionId}: {org:Org;connectionId:string}) {
  const path = "sales/intake/" + connectionId + "/read-access";
  const query = useRead<{ settings: Settings | null }>(path, org.id);
  const saved = query.data?.settings;
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const cache = useQueryClient();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const {comparableWarehouseId, ...values} = fields(form);
    setSaving(true);
    setError("");
    try {
      await api(path, org.id, "POST", {
        ...values, comparableWarehouseId: comparableWarehouseId || undefined,
      });
      form.reset();
      cache.setQueryData([org.id, path], {settings: {
        url: new URL(values.url).href.replace(/\/$/, ""), warehouseId: comparableWarehouseId || null,
      }});
      setEditing(false);
      await cache.invalidateQueries({queryKey:[org.id]});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save read access.");
    } finally {
      setSaving(false);
    }
  }

  return <section className={styles.readAccess} aria-label="WooCommerce read access">
    <h3>WooCommerce read access</h3>
    {query.isLoading && <p role="status">Loading connection settings…</p>}
    {query.error && <p role="alert">{query.error.message}</p>}
    {saved && !editing && <>
      <strong role="status">Read access verified</strong>
      <dl className={styles.readSummary}>
        <dt>Store URL</dt><dd>{saved.url}</dd>
        <dt>Stock coverage</dt><dd>{saved.warehouseId
          ? org.warehouses.find(w => w.id === saved.warehouseId)?.name ?? "Warehouse unavailable"
          : "Coverage unverified"}</dd>
      </dl>
      <button type="button" className="secondary" onClick={() => setEditing(true)}>Replace credentials</button>
    </>}
    {query.data && (!saved || editing) && <form onSubmit={save}>
      <label>HTTPS store URL<input name="url" type="url" defaultValue={saved?.url} readOnly={Boolean(saved)} placeholder="https://shop.example.com" required /></label>
      <label>Consumer key<input name="key" type="password" autoComplete="off" required /></label>
      <label>Consumer secret<input name="secret" type="password" autoComplete="new-password" required /></label>
      <label>Warehouse covering the store’s full stock (optional)
        <select name="comparableWarehouseId" defaultValue={saved?.warehouseId ?? ""}>
          <option value="">Coverage unverified</option>
          {org.warehouses.filter(w => w.active || w.id === saved?.warehouseId).map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </label>
      <div className="actions">
        <button disabled={saving}>{saving ? "Testing read access…" : "Test and save read access"}</button>
        {saved && <button type="button" className="secondary" disabled={saving} onClick={() => {setEditing(false); setError("");}}>Cancel</button>}
      </div>
      {error && <p role="alert">{error}</p>}
    </form>}
  </section>;
}
