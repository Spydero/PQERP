import { useState } from "react";
import { fields, useRead, useWrite, type Org } from "../../lib/api";

type ReturnEntry = {
  id: string;
  kind: string;
  quantity: number;
  holdDelta: number;
  effective: string;
  reason: string;
};
type ReturnRecord = {
  id: string;
  quantity: number;
  status: string;
  reason: string;
  entries: ReturnEntry[];
};
export const returnNames: { [kind: string]: string } = {
  CUSTOMER_RETURN: "Customer return received",
  SUPPLIER_RETURN: "Supplier return dispatched",
  HOLD_RELEASE: "Released from Returns Hold",
  HOLD_DISPOSAL: "Written off from Returns Hold",
};

function ReturnActions({
  org,
  record,
  customer,
  manage,
  rights,
  date,
}: {
  org: Org;
  record: ReturnRecord;
  customer: boolean;
  manage: boolean;
  rights?: string[];
  date: string;
}) {
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [action, setAction] = useState(
    record.status === "POSTED" ? "RELEASE" : customer ? "HOLD" : "DISPATCH",
  );
  const write = useWrite(org.id, () => {
    setKey(crypto.randomUUID());
    setAction("RELEASE");
  });
  const pending = record.status === "AUTHORIZED";
  const held = record.entries.reduce((n, e) => n + e.holdDelta, 0);
  const approve = manage || !!rights?.includes("returns.returnApproval");
  const post = !rights || rights.includes("returns.post");
  const selected = !post ? "CANCEL" : action === "CANCEL" && !approve
    ? (customer ? "HOLD" : "DISPATCH") : action;
  const latest = record.entries.reduce(
    (d, e) => (e.effective.slice(0, 10) > d ? e.effective.slice(0, 10) : d),
    date.slice(0, 10),
  );
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: org.timezone,
  }).format(new Date());
  return (
    <article>
      <h3>
        {record.quantity} authorized · {record.status.toLowerCase()}
      </h3>
      <p>{record.reason}</p>
      {record.entries.map((e) => (
        <p key={e.id}>
          {e.effective.slice(0, 10)} · {returnNames[e.kind]} · {e.quantity}{" "}
          units
          {e.kind === "CUSTOMER_RETURN" &&
            (e.holdDelta ? " into Returns Hold" : " into saleable stock")}{" "}
          · {e.reason}
        </p>
      ))}
      {held > 0 && (
        <p>
          <strong>{held} in Returns Hold</strong>
        </p>
      )}
      {((pending && (post || approve)) || (held > 0 && post)) && (
        <form
          key={record.entries.length}
          onSubmit={(e) => {
            e.preventDefault();
            const f = fields(e.currentTarget);
            write.mutate({
              path:
                "returns/" +
                record.id +
                (selected === "CANCEL" ? "/cancel" : "/post"),
              body:
                selected === "CANCEL"
                  ? { reason: f.reason }
                  : {
                      requestId: key,
                      action: selected,
                      quantity: pending ? record.quantity : Number(f.quantity),
                      effective: f.date,
                      reason: f.reason,
                    },
            });
          }}
        >
          <label>
            Return action
            <select
              value={selected}
              onChange={(e) => setAction(e.target.value)}
            >
              {pending && post && customer && (
                <>
                  <option value="HOLD">Receive into Returns Hold</option>
                  <option value="SALEABLE">
                    Receive inspected goods into saleable stock
                  </option>
                </>
              )}
              {pending && post && !customer && (
                <option value="DISPATCH">Dispatch to supplier</option>
              )}
              {pending && approve && (
                <option value="CANCEL">Cancel authorization</option>
              )}
              {!pending && (
                <option value="RELEASE">
                  Release inspected goods for sale
                </option>
              )}
              {!pending && manage && (
                <option value="DISPOSE">Write off damaged goods</option>
              )}
            </select>
          </label>
          {selected !== "CANCEL" && (
            <label>
              Effective date
              <input
                name="date"
                type="date"
                min={latest}
                max={today}
                defaultValue={today}
                required
              />
            </label>
          )}
          {!pending && (
            <label>
              Units from hold
              <input
                name="quantity"
                type="number"
                min="1"
                max={held}
                defaultValue={held}
                required
              />
            </label>
          )}
          <label>
            {selected === "CANCEL"
              ? "Cancellation reason"
              : "Condition or dispatch note"}
            <input required maxLength={160} name="reason" />
          </label>
          <button disabled={write.isPending}>
            {selected === "CANCEL"
              ? "Cancel authorization"
              : pending
                ? customer
                  ? "Post return receipt"
                  : "Post supplier dispatch"
                : "Post disposition"}
          </button>
        </form>
      )}
      {write.error && <p role="alert">{write.error.message}</p>}
    </article>
  );
}

export function Returns({
  org,
  sourceId,
  customer,
  manage,
  rights,
  date,
}: {
  org: Org;
  sourceId: string;
  customer: boolean;
  manage: boolean;
  rights?: string[];
  date: string;
}) {
  const path = "returns/sources/" + sourceId;
  const query = useRead<{ eligible: number; records: ReturnRecord[] }>(
    path,
    org.id,
    !rights || rights.includes("returns.view"),
  );
  const [form, setForm] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const save = useWrite(org.id, () => {
    setForm(false);
    setKey(crypto.randomUUID());
  });
  if (rights && !rights.includes("returns.view")) return null;
  const approve = manage || !!rights?.includes("returns.returnApproval");
  return (
    <section className="panel document-form">
      <h2>{customer ? "Customer returns" : "Supplier returns"}</h2>
      {query.error && <p role="alert">{query.error.message}</p>}
      {query.data && (
        <>
          <p>{query.data.eligible} units eligible for return</p>
          {approve && query.data.eligible > 0 && !form && (
            <button className="secondary" onClick={() => setForm(true)}>
              Authorize return
            </button>
          )}
          {approve && form && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = fields(e.currentTarget);
                save.mutate({
                  path,
                  body: {
                    requestId: key,
                    quantity: Number(f.quantity),
                    reason: f.reason,
                  },
                });
              }}
            >
              <label>
                Return quantity
                <input
                  type="number"
                  name="quantity"
                  min="1"
                  max={query.data.eligible}
                  defaultValue="1"
                  required
                />
              </label>
              <label>
                Reason for return
                <input name="reason" maxLength={160} required />
              </label>
              <div className="actions">
                <button disabled={save.isPending}>Confirm authorization</button>
                <button
                  className="secondary"
                  type="button"
                  onClick={() => setForm(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
          {query.data.records.map((r) => (
            <ReturnActions
              key={r.id + r.status}
              record={r}
              org={org}
              customer={customer}
              manage={manage}
              rights={rights}
              date={date}
            />
          ))}
        </>
      )}
      {save.error && <p role="alert">{save.error.message}</p>}
    </section>
  );
}
