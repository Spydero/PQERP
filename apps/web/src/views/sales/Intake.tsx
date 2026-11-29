import { useState, type FormEvent } from "react";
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
  cutover: string;
  checkpoint: string | null;
  windowEnd: string | null;
  orders: Item[];
  mappings: { kind: string; external: string; target: string }[];
};
const path = "sales/intake";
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
  const queue = useRead<Connection[]>(path, org.id);
  const [selected, select] = useState("");
  const [orderId, selectOrder] = useState("");
  const [secret, setSecret] = useState("");
  const [kind, setKind] = useState("Customer");
  const [provider, setProvider] = useState("Custom");
  const [error, setError] = useState("");
  const c = queue.data?.find((v) => v.id === selected) ?? queue.data?.[0];
  const order = c?.orders.find((v) => v.id === orderId);
  const write = useWrite<{ credential?: string; id?: string }>(org.id, (v) => {
    setSecret(v.credential ?? "");
  });
  const targets =
    kind === "SKU"
      ? items.map((v) => ({ id: v.id, name: v.code }))
      : kind === "Warehouse"
        ? org.warehouses
        : customers;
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
          if (url === path && result.id) {
            select(result.id);
            selectOrder("");
          }
        },
      },
    );
  }
  const base = path + "/" + c?.id;
  return (
    <section className="panel">
      <div className="heading">
        <h2>Commerce intake</h2>
        <button className="secondary" onClick={() => queue.refetch()}>
          Refresh intake
        </button>
      </div>
      {admin && (
        <details>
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
              Sender
              <select
                name="kind"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
              >
                <option>Custom</option>
                <option>Shopify</option>
              </select>
            </label>
            {provider === "Shopify" && (
              <label>
                Installed myshopify.com domain
                <input required name="shop" />
              </label>
            )}
            <label>
              Cutover instant with UTC offset
              <input
                required
                name="cutover"
                placeholder="2026-12-01T00:00:00Z"
              />
            </label>
            <button disabled={write.isPending}>Create connection</button>
          </form>
        </details>
      )}
      {secret && (
        <p role="status">
          Copy the signing credential now <code>{secret}</code>{" "}
          <button onClick={() => setSecret("")}>Hide credential</button>
        </p>
      )}
      {c && (
        <>
          <label>
            Source connection
            <select
              value={c.id}
              onChange={(e) => {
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
          <p>
            {c.kind} · {c.enabled ? "Active" : "Paused"} · Cutover {c.cutover}
          </p>
          {admin && (
            <details>
              <summary>Connection settings</summary>
              <p>
                Webhook path <code>/api/webhooks/v1/orders/{c.id}</code>
              </p>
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
              {c.kind === "Custom" && (
                <button
                  disabled={write.isPending}
                  onClick={() => send(base + "/settings", { action: "rotate" })}
                >
                  Rotate signing credential
                </button>
              )}
            </details>
          )}
          {edit && (
            <details>
              <summary>Source mappings</summary>
              <form onSubmit={(e) => send(base + "/mapping", form(e))}>
                <label>
                  Mapping type
                  <select
                    name="kind"
                    value={kind}
                    onChange={(e) => setKind(e.target.value)}
                  >
                    {["Customer", "Warehouse", "SKU"].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label>
                  External reference
                  <input name="external" required />
                </label>
                <label>
                  PQERP record
                  <select required name="target">
                    {targets.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button disabled={write.isPending}>Save mapping</button>
              </form>
              {c.mappings.map((m) => (
                <p key={m.kind + m.external}>
                  {m.kind} · {m.external} → {m.target}
                </p>
              ))}
            </details>
          )}
          {edit && (
            <details>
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
                    Order from source list (v1 JSON)
                    <textarea required name="order" />
                  </label>
                  <button disabled={write.isPending}>Recover order</button>
                </form>
              )}
            </details>
          )}
          <h3>Received orders</h3>
          {!c.orders.length && <p>No deliveries yet.</p>}
          {c.orders.map((v) => (
            <div className="row" key={v.id}>
              <button className="link" onClick={() => selectOrder(v.id)}>
                Order {v.external}
              </button>
              <span>{v.status}</span>
              <span>{v.reason}</span>
            </div>
          ))}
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
