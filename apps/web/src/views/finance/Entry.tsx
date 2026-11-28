import { useState } from "react";
import {
  fields,
  useRead,
  useWrite,
  type Org,
  type Receipt,
} from "../../lib/api";
import { allocationAmount, minor, formatMinor } from "./money";
import { transferDestination, type Doc } from "./types";
export function Entry({
  org,
  kind,
  docs,
  done,
  draft,
}: {
  org: Org;
  kind: string;
  docs: Doc[];
  done: (d: Doc) => void;
  draft?: Doc;
}) {
  const [requestId] = useState(() => draft?.requestId ?? crypto.randomUUID());
  const [account, setAccount] = useState<"Cash" | "Bank">(draft?.input.account ?? "Cash");
  const [parent, setParent] = useState(draft?.sourceId ?? "");
  const customerReceipt = kind === "Customer receipt";
  const [allocations, setAllocations] = useState<Record<string, string>>(() =>
    Object.fromEntries((draft?.input.allocations ?? []).map(a => [a.sourceId, a.amount])));
  const [supplier, setSupplier] = useState("");
  const write = useWrite<Doc>(org.id, done);
  const suppliers = useRead<{ id: string; name: string }[]>(
    "purchasing/suppliers",
    org.id,
    kind === "Bill",
  );
  const receipts = useRead<Receipt[]>(
    "inventory/receipts",
    org.id,
    kind === "Bill",
  );
  const orders = useRead<{ id: string; supplierId: string }[]>(
    "purchasing/orders",
    org.id,
    kind === "Bill",
  );
  const legacyOrders = useRead<
    {
      id: string;
      reference: string;
      billingRequired: boolean;
      shipments: { id: string; reference: string }[];
    }[]
  >("sales/orders", org.id, kind === "External invoice");
  const [portionId, setPortion] = useState("");
  const [componentCounts, setComponentCounts] = useState<
    Record<string, number>
  >({});
  const returns = useRead<
    { id: string; sourceId: string; quantity: number; reason: string }[]
  >(
    "finance/documents/" + parent + "/returns",
    org.id,
    kind === "Credit" && !!parent,
  );
  const source = docs.find((d) => d.id === parent);
  const settle = ["Customer receipt", "Supplier payment"].includes(kind);
  const match = (receipts.data ?? []).filter(
    (r) =>
      r.postedAt &&
      r.purchase &&
      orders.data?.some(
        (o) => o.id === r.purchase?.orderId && o.supplierId === supplier,
      ),
  );
  const sources = docs.filter(
    (d) =>
      d.postedAt &&
      (kind === "Refund"
        ? d.kind === "Credit"
        : kind === "Credit"
          ? ["Invoice", "Bill"].includes(d.kind)
          : d.kind === (kind === "Customer receipt" ? "Invoice" : "Bill") &&
            Number(d.outstanding) > 0),
  );
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: org.timezone,
  }).format(new Date());
  return (
    <section className="panel">
      <h2>{draft ? "Revise" : "New"} {kind.toLowerCase()}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = fields(e.currentTarget);
          const body: Record<string, unknown> = { ...f, kind, requestId };
          if (kind === "Bill") {
            if (!f.sharedFreight) delete body.sharedFreight;
            if (!f.allocationBasis) delete body.allocationBasis;
            body.supplierId = supplier;
            body.lines = match
              .filter((r) => Number(f["qty" + r.id]) > 0)
              .map((r) => ({
                receiptId: r.id,
                quantity: Number(f["qty" + r.id]),
                unitPrice: f["price" + r.id],
                discount: f["discount" + r.id],
                freight: f["freight" + r.id],
                tax: f["tax" + r.id],
                components: componentCounts[r.id]
                  ? Array.from({ length: componentCounts[r.id] }, (_, i) => ({
                      name: f["componentName" + r.id + i],
                      amount: f["componentAmount" + r.id + i],
                      recoverability: f["componentRecovery" + r.id + i],
                    }))
                  : undefined,
                taxName: f["taxName" + r.id],
                recoverability: f["recoverability" + r.id],
              }));
          }
          if (settle)
            body.allocations = sources
              .filter((d) => Number(f[d.id]) > 0)
              .map((d) => ({ sourceId: d.id, amount: allocationAmount(f[d.id]) }));
          if (kind === "Credit") {
            body.quantity = Number(f.quantity);
            if (!f.returnId) delete body.returnId;
            if (!f.costCredit) delete body.costCredit;
          }
          write.mutate({ path: draft ? "finance/documents/"+draft.id : "finance/documents", method:draft?"PUT":"POST", body:{...body,expectedFingerprint:draft?.fingerprint} });
        }}
      >
        <div className="grid">
          <label>
            {customerReceipt ? "Receipt reference" : "Document reference"}
            <input name="reference" required defaultValue={draft?.reference} />
          </label>
          <label>
            {customerReceipt ? "Payment received on" : "Effective date"}
            <input
              type="date"
              name="effective"
              required
              max={today}
              defaultValue={draft?.input.effective ?? today}
            />
          </label>
          {!["Credit", "Bill", "External invoice"].includes(kind) && (
            <label>
              {kind === "Transfer" ? "Transfer from" : "Account"}
              <select name="account" value={account} onChange={(e) => setAccount(e.target.value === "Bank" ? "Bank" : "Cash")}>
                <option>Cash</option>
                <option>Bank</option>
              </select>
            </label>
          )}
          {kind === "Transfer" && (
            <label>
              Transfer to
              <input readOnly value={transferDestination(account)} />
            </label>
          )}
          {!settle && kind !== "Bill" && (
            <label>
              Amount ({org.currency})
              <input required type="number" min="0" step=".01" defaultValue={draft?.input.amount} name="amount" />
            </label>
          )}
        </div>
        {kind === "External invoice" && (
          <div className="grid">
            <label>
              Original issuer
              <input required name="issuer" />
            </label>
            <label>
              Historical order
              <select
                required
                name="orderId"
                value={parent}
                onChange={(e) => {
                  setParent(e.target.value);
                  setPortion("");
                }}
              >
                <option value="">Select order</option>
                {legacyOrders.data
                  ?.filter((o) => !o.billingRequired && o.shipments.length)
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.reference}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Shipment
              <select required name="shipmentId">
                {legacyOrders.data
                  ?.find((o) => o.id === parent)
                  ?.shipments.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.reference || s.id}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        )}
        {kind === "Bill" && (
          <>
            <label>
              Supplier
              <select
                required
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
              >
                <option value="">Choose supplier</option>
                {suppliers.data?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            {match.map((r) => {
              const remaining =
                r.quantity -
                docs
                  .filter((d) => d.kind === "Bill" && d.postedAt)
                  .flatMap((d) => d.lines)
                  .filter((l) => l.sourceId === r.id)
                  .reduce((s, l) => s + l.quantity, 0);
              return (
                <fieldset key={r.id}>
                  <legend>
                    {r.reference} · {r.sku.code} · {remaining} eligible at{" "}
                    {r.cost}
                  </legend>
                  <div className="grid">
                    <label>
                      Matched units
                      <input
                        type="number"
                        min="0"
                        max={remaining}
                        name={"qty" + r.id}
                        defaultValue="0"
                      />
                    </label>
                    {["price", "discount", "freight", "tax", "taxName"].map(
                      (k) => (
                        <label key={k}>
                          {
                            {
                              price: "Supplier unit price",
                              discount: "Discount",
                              freight: "Allocated freight",
                              tax: "Supplier tax amount",
                              taxName: "Tax component",
                            }[k]
                          }
                          <input
                            name={k + r.id}
                            defaultValue={
                              k === "price"
                                ? r.cost
                                : k === "taxName"
                                  ? "Supplier tax"
                                  : "0"
                            }
                          />
                        </label>
                      ),
                    )}
                    <label>
                      Tax recoverability
                      <select name={"recoverability" + r.id}>
                        <option>Unresolved</option>
                        <option>Recoverable</option>
                        <option>Non-recoverable</option>
                      </select>
                    </label>
                  </div>
                  {Array.from(
                    { length: componentCounts[r.id] ?? 0 },
                    (_, i) => (
                      <div key={i} className="grid">
                        <label>
                          Component name
                          <input name={"componentName" + r.id + i} required />
                        </label>
                        <label>
                          Component amount
                          <input
                            name={"componentAmount" + r.id + i}
                            type="number"
                            min="0"
                            step=".01"
                            required
                          />
                        </label>
                        <label>
                          Component recoverability
                          <select name={"componentRecovery" + r.id + i}>
                            <option>Unresolved</option>
                            <option>Recoverable</option>
                            <option>Non-recoverable</option>
                          </select>
                        </label>
                      </div>
                    ),
                  )}
                  <button
                    type="button"
                    className="secondary"
                    disabled={(componentCounts[r.id] ?? 0) >= 12}
                    onClick={() =>
                      setComponentCounts({
                        ...componentCounts,
                        [r.id]: (componentCounts[r.id] ?? 0) + 1,
                      })
                    }
                  >
                    Add tax breakdown
                  </button>
                </fieldset>
              );
            })}
            <div className="grid">
              <label>
                Supplier total
                <input
                  name="supplierTotal"
                  required
                  type="number"
                  step=".01"
                  min="0"
                />
              </label>
              <label>
                Shared freight source amount
                <input name="sharedFreight" />
              </label>
              <label>
                Freight allocation basis
                <input name="allocationBasis" />
              </label>
              <label>
                Supplier round-off
                <input name="roundOff" defaultValue="0" />
              </label>
            </div>
          </>
        )}
        {settle && (
          <fieldset>
            <legend>Allocate payment</legend>
            {sources.map((s) => {
              const balance = minor(s.outstanding ?? "0");
              const paid = minor(allocationAmount(allocations[s.id] || "0") ?? "");
              return <div key={s.id}><label>
                {s.number ?? s.reference} · {s.partyName} · {org.currency} {s.outstanding}{" "}
                outstanding
                <input
                  type="number"
                  name={s.id}
                  min="0"
                  max={s.outstanding ?? "0"}
                  step=".01"
                  value={allocations[s.id] ?? "0"}
                  onChange={e => {
                    const input = e.currentTarget;
                    input.setCustomValidity(input.value && allocationAmount(input.value) === null
                      ? "Enter an amount with up to 16 whole digits and two decimal places." : "");
                    setAllocations({...allocations, [s.id]: input.value});
                  }}
                />
              </label>
                {customerReceipt && paid !== null && balance !== null && paid > 0n && paid <= balance &&
                  <p>Remaining after posting · {org.currency} {formatMinor(balance - paid)}</p>}
              </div>;
            })}
          </fieldset>
        )}
        {["Credit", "Refund"].includes(kind) && (
          <label>
            Source document
            <select
              name="sourceId"
              required
              value={parent}
              onChange={(e) => {
                setParent(e.target.value);
                setPortion("");
              }}
            >
              <option value="">Choose document</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.number ?? s.reference} · {s.partyName}
                </option>
              ))}
            </select>
          </label>
        )}
        {kind === "Credit" && (
          <div className="grid">
            <label>
              Original line
              <select
                required
                name="portionId"
                value={portionId || source?.lines[0]?.id || ""}
                onChange={(e) => setPortion(e.target.value)}
              >
                {source?.lines.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.evidence.sku} · {l.quantity} units · {l.amount}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Credit type
              <select name="category">
                <option>Price allowance</option>
                <option>Goods return</option>
                <option>Correction</option>
              </select>
            </label>
            {source?.kind === "Bill" && (
              <label>
                Inventory cost portion of credit
                <input name="costCredit" type="number" min="0" step=".01" />
              </label>
            )}
            <label>
              Credited units
              <input name="quantity" type="number" min="0" defaultValue="0" />
            </label>
            <label>
              Physical return
              <select name="returnId">
                <option value="">No physical return</option>
                {returns.data
                  ?.filter(
                    (r) =>
                      r.sourceId ===
                      (
                        source?.lines.find((l) => l.id === portionId) ??
                        source?.lines[0]
                      )?.sourceId,
                  )
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.quantity} units · {r.reason}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Reason
              <input name="reason" required />
            </label>
          </div>
        )}
        <button disabled={write.isPending}>Save draft</button>
        {write.error && <p role="alert">{write.error.message}</p>}
      </form>
    </section>
  );
}
