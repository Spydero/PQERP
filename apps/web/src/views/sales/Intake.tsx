import { useEffect, useRef, useState, type FormEvent } from "react";
import {WooReadAccess} from "./WooReadAccess";
import {StoreComparison} from "./StoreComparison";
import styles from "./Intake.module.css";
import { fields, useRead, useWrite, type Org, type Sku } from "../../lib/api";

type Item = {
  id: string;
  external: string;
  status: string;
  reason: string;
  created: string | null;
  draftId: string | null;
  snapshot: unknown;
  events: { id: string; action: string; detail: string; at: string }[];
};
type Connection = {
  id: string;
  name: string;
  kind: string;
  enabled: boolean;
  webhookUrl: string;
  cutover: string;
  defaultWarehouseId: string | null;
  checkpoint: string | null;
  windowEnd: string | null;
  orders: Item[];
  mappings: { kind: string; external: string; target: string }[];
};
const path = "sales/intake";
function CopyButton({ value, label, secondary }: { value: string; label: string; secondary?: boolean }) {
  const [feedback, setFeedback] = useState<{ copied: boolean } | null>(null);
  useEffect(() => {
    if (!feedback?.copied) return;
    const timer = window.setTimeout(() => setFeedback(null), 2500);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback({ copied: true });
    } catch {
      setFeedback({ copied: false });
    }
  }

  return <>
    <button type="button" className={secondary ? "secondary" : undefined} onClick={copy}>
      <span aria-live="polite">{feedback?.copied ? "Copied" : label}</span>
    </button>
    {feedback?.copied === false && <span role="status">Clipboard unavailable. Select the value and copy it manually.</span>}
  </>;
}
export function Intake({
  org,
  items,
  customers,
  admin,
  edit,
  open,
}: {
  org: Org;
  items: Sku[];
  customers: { id: string; name: string }[];
  admin: boolean;
  edit: boolean;
  open: (id: string) => void;
}) {
  const recovery = useRef<HTMLDetailsElement>(null);
  const detail = useRef<HTMLHeadingElement>(null);
  const queue = useRead<Connection[]>(path, org.id, true, 2000);
  const connectForm = useRef<HTMLDetailsElement>(null);
  const [selected, select] = useState("");
  const [orderId, selectOrder] = useState("");
  const [secret, setSecret] = useState("");
  const [addingMapping, setAddingMapping] = useState(false);
  const [kind, setKind] = useState("Customer");
  const [external, setExternal] = useState("");
  const [target, setTarget] = useState("");
  const warehouses = org.warehouses.filter(w => w.active);
  const [customCutover, setCustomCutover] = useState(false);
  const [provider, setProvider] = useState("WooCommerce");
  const [error, setError] = useState("");
  const c = queue.data?.find((v) => v.id === selected) ?? queue.data?.[0];
  const order = c?.orders.find((v) => v.id === orderId);
  const write = useWrite<{ credential?: string; id?: string }>(org.id, (v) => {
    setSecret(v.credential ?? "");
  });
  const records: Record<string, {id: string; name: string}[]> = {
    SKU: items.map(item => ({ id: item.id, name: item.code })),
    Warehouse: org.warehouses,
    Customer: customers,
  };
  const targets = records[kind];
  const matches = targets.filter(record => record.name === external.trim());
  const targetId = target || (matches.length === 1 ? matches[0].id : "");
  function clearMapping() {
    setExternal("");
    setTarget("");
  }
  function form(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    return fields(e.currentTarget);
  }
  function send(url: string, body: unknown) {
    setError("");
    setSecret("");
    write.mutate(
      { path: url, body },
      {
        onSuccess: (result) => {
          if (url === base + "/mapping") {
            setAddingMapping(false);
            clearMapping();
          }
          if (url === path && result.id) {
            if (connectForm.current) connectForm.current.open = false;
            setAddingMapping(false);
            clearMapping();
            select(result.id);
            selectOrder("");
          }
        },
      },
    );
  }
  const base = path + "/" + c?.id;
  return (
    <section className={`panel ${styles.intake}`}>
      <div className="heading">
        <div><h2>Incoming store orders</h2>
          <p>Your store sends order notifications to PQERP. Eligible orders become Sales drafts.</p></div>
        <button className="secondary" onClick={() => queue.refetch()}>
          Refresh intake
        </button>
      </div>
      {admin && (
        <details ref={connectForm}>
          <summary>Connect a store</summary>
          <form
            onSubmit={(e) => {
              const f = form(e);
              send(path, {
                ...f,
                ...(f.kind === "Custom" ? { shop: undefined } : {}),
              });
            }}
          >
            <label>
              Connection name
              <input name="name" required />
            </label>
            <label>
              Store platform
              <select
                name="kind"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
              >
                <option>WooCommerce</option>
                <option>Shopify</option>
                <option value="Custom">Other / custom storefront</option>
              </select>
            </label>
            {provider === "Shopify" && (
              <label>
                Installed myshopify.com domain
                <input required name="shop" />
              </label>
            )}
            <label>
              Fulfilment warehouse
              <select required name="defaultWarehouseId" defaultValue={warehouses.length === 1 ? warehouses[0].id : ""}>
                <option value="" disabled>Choose a warehouse</option>
                {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </label>
            <label>Import orders starting
              <select value={customCutover ? "custom" : "now"} onChange={e => setCustomCutover(e.target.value === "custom")}>
                <option value="now">When I connect this store</option>
                <option value="custom">At a specific time</option>
              </select>
            </label>
            {customCutover && <label>
              Cutover instant with UTC offset
              <input
                required
                name="cutover"
                placeholder="2026-12-01T00:00:00Z"
              />
            </label>}
            <p>Orders match by SKU. New store buyers get a customer record. Guest orders share a guest account for this store.</p>
            <button disabled={write.isPending}>Create connection</button>
          </form>
        </details>
      )}
      {secret && (
        <p className={styles.credential} role="status">
          Copy the signing credential now <code>{secret}</code>{" "}
          <CopyButton value={secret} label="Copy credential" />{" "}
          <button onClick={() => setSecret("")}>Hide credential</button>
        </p>
      )}
      {c && (
        <>
          <div className={styles.connection}>
          <label>
            Source connection
            <select
              value={c.id}
              onChange={(e) => {
                setAddingMapping(false);
                clearMapping();
                select(e.target.value);
                selectOrder("");
                setSecret("");
              }}
            >
              {queue.data?.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
          <div className={styles.meta}>
            <strong>{c.enabled ? "Active" : "Paused"}</strong>
            <span>{c.kind === "Custom" ? "Custom sender" : c.kind}</span>
            <span>Cutover <time dateTime={c.cutover}>{new Intl.DateTimeFormat("en-GB", {
              dateStyle: "medium", timeStyle: "medium", timeZone: "UTC"
            }).format(new Date(c.cutover))} UTC</time></span>
            {c.defaultWarehouseId && <span>Warehouse {org.warehouses.find(w => w.id === c.defaultWarehouseId)?.name}</span>}
          </div></div>
          {admin && (
            <div className={styles.endpoint}>
              <div className={styles.copyRow}><label>PQERP receiving URL<input readOnly value={c.webhookUrl ?? ""} onFocus={e => e.target.select()} /></label>
              <CopyButton key={c.webhookUrl} value={c.webhookUrl} label="Copy URL" secondary /></div>
              {c.kind === "Custom" && <p>Your storefront or adapter sends signed PQERP v1 orders to this address. For WooCommerce’s built-in webhook form, choose WooCommerce when connecting the store.</p>}
              {c.kind === "Shopify" && <p>Register this destination with your Shopify app so Shopify can send order events to PQERP.</p>}
              {c.kind === "WooCommerce" && <p>In WooCommerce → Settings → Advanced → Webhooks, choose Add webhook.
                Select Active and Order created. Paste the URL into Delivery URL and the signing credential into Secret.
                Choose WP REST API Integration v3 and save.</p>}
            </div>
          )}
          {admin && (
            <details>
              <summary>Connection settings</summary>
              <div className="actions">
              <button
                disabled={write.isPending}
                onClick={() =>
                  send(base + "/settings", {
                    action: c.enabled ? "pause" : "resume",
                  })
                }
              >
                {c.enabled ? "Pause" : "Resume"} intake
              </button>
              {c.kind !== "Shopify" && (
                <button
                  disabled={write.isPending}
                  onClick={() => send(base + "/settings", { action: "rotate" })}
                >
                  Rotate signing credential
                </button>
              )}</div>
              {c.kind === "WooCommerce" && <WooReadAccess key={c.id} org={org} connectionId={c.id} />}
            </details>
          )}
          {edit && (
            <details>
              <summary>Source mappings</summary>
              {c.mappings.length > 0 && <table className={styles.mappings} aria-label="Saved source mappings">
                <thead><tr><th>Type</th><th>Store reference</th><th>PQERP record</th></tr></thead>
                <tbody>{c.mappings.map(m => <tr key={m.kind + m.external}>
                  <td>{m.kind}</td><td>{m.external}</td>
                  <td>{records[m.kind]?.find(r => r.id === m.target)?.name ?? "Record unavailable"}</td>
                </tr>)}</tbody>
              </table>}
              {addingMapping ? <form className={styles.mappingForm} onSubmit={(e) => send(base + "/mapping", form(e))}>
                <label>
                  Mapping type
                  <select
                    name="kind"
                    value={kind}
                    onChange={(e) => { setKind(e.target.value); clearMapping(); }}
                  >
                    {["Customer", "Warehouse", "SKU"].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Store reference
                  <input name="external" value={external} required onChange={e => { setExternal(e.target.value); setTarget(""); }} />
                </label>
                <label>
                  PQERP record
                  <select required name="target" value={targetId} onChange={e => setTarget(e.target.value)}>
                    <option disabled value="">Choose a PQERP record</option>
                    {targets.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="actions"><button disabled={write.isPending || !targetId || !external.trim()}>Save mapping</button>
                  <button type="button" className="secondary" disabled={write.isPending} onClick={() => {setAddingMapping(false); clearMapping();}}>Cancel</button>
                </div>
              </form> : <button className="secondary" onClick={() => setAddingMapping(true)}>Add mapping</button>}
            </details>
          )}
          {c.kind==="WooCommerce" && <StoreComparison key={c.id} org={org.id} id={c.id} enabled={c.enabled} admin={admin} open={open}
            review={id=>{selectOrder(id);requestAnimationFrame(()=>detail.current?.scrollIntoView());}}
            recover={edit?()=>{if(recovery.current){recovery.current.open=true;recovery.current.scrollIntoView();}}:undefined}/>}
          {edit && (
            <details ref={recovery}>
              <summary>Recover missed orders</summary>
              {c.kind === "Shopify" ? (
                <>
                  <p>
                    Last completed scan {c.checkpoint ?? "None"} ·{" "}
                    {c.windowEnd ? "Scan in progress" : "Ready"}
                  </p>
                  <button
                    disabled={write.isPending || !c.enabled}
                    onClick={() => send(base + "/recover", {})}
                  >
                    {c.windowEnd ? "Continue recovery" : "Scan Shopify orders"}
                  </button>
                </>
              ) : (
                <form
                  key={c.id}
                  onSubmit={(e) => {
                    const f = form(e);
                    try {
                      send(base + "/recover", JSON.parse(f.order));
                    } catch {
                      setError("Enter a valid JSON order.");
                    }
                  }}
                >
                  <label>
                    {c.kind === "WooCommerce" ? "WooCommerce order (REST API v3 JSON)" : "Order from source list (v1 JSON)"}
                    <textarea required name="order" />
                  </label>
                  <button disabled={write.isPending || !c.enabled}>Recover order</button>
                </form>
              )}
            </details>
          )}
          <h3 ref={detail}>Received orders</h3>
          {!c.orders.length && <p>No deliveries yet.</p>}
          {c.orders.length > 0 && <table className={styles.received} aria-label="Received orders">
            <thead><tr><th scope="col">Order</th><th scope="col">Import status</th></tr></thead>
            <tbody>{c.orders.map(v => <tr key={v.id}>
              <td><button className="link" onClick={() => selectOrder(v.id)}>Order {v.external}</button></td>
              <td>{v.status}{v.reason && <p className={styles.orderReason}>{v.reason}</p>}</td>
            </tr>)}</tbody>
          </table>}
          {order && (
            <article key={order.id}>
              <h3>Source order {order.external}</h3>
              <p>Originally created {order.created ?? "Unknown"}</p>
              {order.draftId && (
                <button onClick={() => open(order.draftId!)}>
                  Open linked Sales order
                </button>
              )}
              {edit && (
                <>
                  <button
                    disabled={write.isPending || !c.enabled}
                    onClick={() =>
                      send(base + "/orders/" + order.id + "/action", {
                        action: "replay",
                      })
                    }
                  >
                    Replay order
                  </button>
                  <form
                    onSubmit={(e) =>
                      send(base + "/orders/" + order.id + "/action", {
                        ...form(e),
                        action: "note",
                      })
                    }
                  >
                    <label>
                      Reconciliation disposition
                      <input required maxLength={160} name="note" />
                    </label>
                    <button>Record disposition</button>
                  </form>
                </>
              )}
              <details>
                <summary>Original order evidence</summary>
                <pre style={{ overflowX: "auto" }}>
                  {JSON.stringify(order.snapshot, null, 2)}
                </pre>
              </details>
              <h3>Processing history</h3>
              {order.events.map((v) => (
                <p key={v.id}>
                  <time>{v.at}</time> · {v.action} · {v.detail}
                </p>
              ))}
            </article>
          )}
        </>
      )}
      {!queue.isLoading && !c && <p>No source connections.</p>}
      {(error || write.error || queue.error) && (
        <p role="alert">
          {error || write.error?.message || queue.error?.message}
        </p>
      )}
    </section>
  );
}
