import { useState, useRef } from "react";
import { useWrite } from "../../lib/api";
import { Bars, path, type Row, type Supplier } from "./Replenishment";

export function selection(r: Row, supplierId: string) {
  const c = r.constraints.find((c) => c.supplierId === supplierId);
  const gap = r.coverage?.remaining ?? 0,
    multiple = c?.multiple ?? 1;
  const quantity = gap
    ? Math.ceil(Math.max(gap, c?.minimum ?? 0) / multiple) * multiple
    : 0;
  return {
    key: r.key,
    version: r.version,
    supplierId,
    quantity,
    price: "",
    reason: "",
    reviewed: false,
  };
}
export type Line = ReturnType<typeof selection>;
type Draft = { id: string; reference: string };
function amount(l: Line) {
  if (
    !/^\d{1,14}(\.\d{1,4})?$/.test(l.price) ||
    !Number.isSafeInteger(l.quantity) ||
    l.quantity < 1
  )
    return null;
  const [whole, fraction = ""] = l.price.split(".");
  return BigInt(whole + fraction.padEnd(4, "0")) * BigInt(l.quantity);
}
function display(value: bigint) {
  const digits = value.toString().padStart(5, "0");
  return (
    digits.slice(0, -4) +
    "." +
    digits
      .slice(-4)
      .replace(/0{1,2}$/, "")
      .padEnd(2, "0")
  );
}
export function Worksheet({
  org,
  rows,
  suppliers,
  currency,
  lines,
  setLines,
  order,
}: {
  org: string;
  rows: Row[];
  suppliers: Supplier[];
  currency: string;
  lines: Line[];
  setLines: (lines: Line[]) => void;
  order: (id: string) => void;
}) {
  const [references, setReferences] = useState<Record<string, string>>({});
  const request = useRef({ payload: "", id: "" });
  const [created, setCreated] = useState<Draft[]>([]);
  const save = useWrite<Draft[]>(org, (result) => {
    setCreated(result);
    setLines([]);
    setReferences({});
  });
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const group = (l: Line) =>
    JSON.stringify([byKey.get(l.key)?.warehouseId, l.supplierId]);
  const groups = new Map<string, Line[]>(),
    totals = new Map<string, bigint>();
  for (const l of lines) {
    const key = group(l);
    groups.set(key, [...(groups.get(key) ?? []), l]);
    if (l.supplierId)
      totals.set(
        l.supplierId,
        (totals.get(l.supplierId) ?? 0n) + (amount(l) ?? 0n),
      );
  }
  const supplier = (id: string) =>
    suppliers.find((s) => s.id === id)?.name ?? "Choose supplier";
  const stale = (l: Line) => byKey.get(l.key)?.version !== l.version;
  const incomplete = lines.some(
    (l) => stale(l) || !l.supplierId || amount(l) === null,
  );
  const oversized = [...groups.values()].some((g) => g.length > 50);
  function change() {
    save.reset();
  }
  function edit(l: Line, patch: Partial<Line>) {
    change();
    setLines(lines.map((x) => (x === l ? { ...x, ...patch } : x)));
  }
  return (
    <>
      {created.length > 0 && (
        <section className="panel">
          <h2>Created purchase drafts</h2>
          {created.map((d) => (
            <button key={d.id} onClick={() => order(d.id)}>
              {d.reference}
            </button>
          ))}
        </section>
      )}
      {!lines.length ? (
        <p>Add requirements from Planning to review purchases here.</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const selected = lines.map((l) => ({
              ...l,
              reference: references[group(l)],
            }));
            const payload = JSON.stringify(selected);
            if (request.current.payload !== payload)
              request.current = { payload, id: crypto.randomUUID() };
            save.mutate({
              path: path + "/drafts",
              body: { requestId: request.current.id, lines: selected },
            });
          }}
        >
          <fieldset disabled={save.isPending}>
            <p>
              Review all selected items, including those outside current
              filters. Prices and references are entered manually. All drafts
              are created together.
            </p>
            {lines.map((l) => {
              const r = byKey.get(l.key),
                c = r?.constraints.find((x) => x.supplierId === l.supplierId);
              const override =
                l.quantity < (c?.minimum ?? 0) ||
                l.quantity % (c?.multiple ?? 1) !== 0;
              return (
                <section key={l.key} className="panel">
                  <div className="report-toolbar">
                    <h3>
                      {r
                        ? r.sku + " · " + r.warehouse
                        : "Unavailable selection"}
                    </h3>
                    <button
                      className="secondary"
                      type="button"
                      onClick={() => {
                        change();
                        setLines(lines.filter((x) => x !== l));
                      }}
                    >
                      Remove
                    </button>
                  </div>
                  {stale(l) ? (
                    <p role="alert">
                      Evidence changed. Remove this line and review it again in
                      Planning.
                    </p>
                  ) : (
                    r?.coverage && (
                      <>
                        <p>
                          Required {r.coverage.required} · Drafts{" "}
                          {r.draftPurchases} · Remaining {r.coverage.remaining}{" "}
                          · Excess {r.coverage.excess} {r.unit}
                        </p>
                        {r.coverage.draftsClearTrigger && (
                          <p>
                            Existing drafts would clear the trigger. Any
                            remaining gap is still shown.
                          </p>
                        )}
                        {r.supply
                          .filter((s) => !s.confirmed)
                          .map((s) => (
                            <p key={s.lineId}>
                              {s.reference} · {s.outstanding} in draft
                            </p>
                          ))}
                        <div className="rp-fields">
                          <label>
                            Supplier
                            <select
                              required
                              value={l.supplierId}
                              onChange={(e) =>
                                edit(l, selection(r, e.target.value))
                              }
                            >
                              <option value="">Choose supplier</option>
                              {suppliers.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Purchase quantity
                            <input
                              type="number"
                              required
                              min="1"
                              max="2147483647"
                              value={l.quantity || ""}
                              onChange={(e) =>
                                edit(l, {
                                  quantity: Number(e.target.value),
                                  reviewed: false,
                                })
                              }
                            />
                          </label>
                          <label>
                            Unit price ({currency})
                            <input
                              required
                              inputMode="decimal"
                              value={l.price}
                              onChange={(e) =>
                                edit(l, { price: e.target.value })
                              }
                            />
                          </label>
                          <label>
                            {override
                              ? "Reason for supplier exception (required)"
                              : "Review note"}
                            <input
                              maxLength={500}
                              required={override}
                              value={l.reason}
                              onChange={(e) =>
                                edit(l, { reason: e.target.value })
                              }
                            />
                          </label>
                        </div>
                        <p>
                          Minimum {c?.minimum ?? 0} · Multiple{" "}
                          {c?.multiple ?? 1} · Suggested{" "}
                          {selection(r, l.supplierId).quantity} · Line estimate{" "}
                          {amount(l) === null
                            ? "incomplete"
                            : display(amount(l)!)}{" "}
                          {currency}
                        </p>
                        {l.price && amount(l) === null && (
                          <p>
                            Enter a positive whole quantity and a nonnegative
                            price with up to four decimal places.
                          </p>
                        )}
                        {r.draftPurchases > 0 && (
                          <label className="rp-check">
                            <input
                              type="checkbox"
                              required
                              checked={l.reviewed}
                              onChange={(e) =>
                                edit(l, { reviewed: e.target.checked })
                              }
                            />
                            I reviewed the existing drafts and want this
                            additional purchase.
                          </label>
                        )}
                      </>
                    )
                  )}
                </section>
              );
            })}
            <section className="panel">
              <h2>Draft references</h2>
              {[...groups].map(([key, g]) => (
                <label key={key}>
                  {supplier(g[0].supplierId)} · {byKey.get(g[0].key)?.warehouse}{" "}
                  · {g.length} {g.length === 1 ? "line" : "lines"}
                  <input
                    required
                    maxLength={160}
                    value={references[key] ?? ""}
                    onChange={(e) => {
                      change();
                      setReferences({ ...references, [key]: e.target.value });
                    }}
                  />
                </label>
              ))}
              {oversized && (
                <p role="alert">
                  Remove lines until every supplier and warehouse group has at
                  most 50.
                </p>
              )}
              <h2>Estimated expenditure by supplier · {currency}</h2>
              <p>
                Quantity × entered price. No tax calculation or cash posting.{" "}
                {incomplete
                  ? "Totals are incomplete. Fill missing values and review changed lines."
                  : ""}
              </p>
              {[...totals].map(([id, n]) => (
                <p key={id}>
                  {supplier(id)} · {display(n)} {currency}
                </p>
              ))}
              <Bars
                values={[...totals].map(([id, n]) => [
                  supplier(id),
                  Number(n) / 10000,
                ])}
              />
              {save.error && (
                <p role="alert">
                  {save.error.message} Check History if the connection was
                  interrupted. Retry unchanged to recover the same submission.
                </p>
              )}
              <button disabled={incomplete || oversized || save.isPending}>
                {save.isPending ? "Creating drafts…" : "Create purchase drafts"}
              </button>
            </section>
          </fieldset>
        </form>
      )}
    </>
  );
}
