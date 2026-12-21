import { useState } from "react";
import { fields, useRead, useWrite, type Org, type Sku } from "../../lib/api";
import { transferDestination, type Doc, type Flow, type Setup } from "./types";
import { InvoicingSetup } from "./Setup";
import { formatMinor, minor } from "./money";
import { Entry } from "./Entry";

function QueryStatus({ label, query }: {
  label: string;
  query: { data: unknown; error: Error | null; isFetching: boolean; refetch: () => Promise<unknown> };
}) {
  if (query.error) return <p role="alert">
    {label} could not be loaded. <span>{query.error.message}</span> {query.data !== undefined && (!Array.isArray(query.data) || query.data.length > 0) && "Showing the last available data."}{" "}
    <button className="secondary" disabled={query.isFetching} onClick={() => void query.refetch()}>Retry</button>
  </p>;
  if (query.data === undefined || query.isFetching)
    return <p role="status">{query.data === undefined ? "Loading" : "Refreshing"} {label.toLowerCase()}…</p>;
  return null;
}

type Props = {
  area: string;
  org: Org;
  manage: boolean;
  rights?:string[];
  owner:boolean;
  items: Sku[];
  selected: string;
  select: (id: string) => void;
  openSale: (id: string) => void;
  openReceipt: (id: string) => void;
};
export function Finance({
  area,
  org,
  manage,
  owner, rights,
  items,
  selected,
  select,
  openSale,
  openReceipt,
}: Props) {
  const docs = useRead<Doc[]>("finance/documents", org.id);
  const evidence = useRead<
    {
      receiptId: string;
      reference: string;
      sku: string;
      original: string;
      eligible: number;
      knownCost: string;
      difference: string;
      unresolved: boolean;
      documents: { id: string; reference: string }[];
    }[]
  >("finance/receipt-evidence", org.id, area === "Billing");
  const settings = useRead<Setup>("finance/setup", org.id);
  const [mode, setMode] = useState("");
  const [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const query = new URLSearchParams();
  if (area === "Cash Flow" && from) query.set("from", from);
  if (area === "Cash Flow" && to) query.set("to", to);
  const flow = useRead<Flow>(
    "finance/flow?" + query,
    org.id,
    area !== "Billing",
  );
  const list = docs.data ?? [];
  // Keep last-known rows during refresh, but only a completed read can confirm zero.
  const documentsCurrent = docs.isSuccess && !docs.isFetching;
  const awaiting = list.filter(d =>
    d.postedAt && d.entries.length && !d.reconciliation && d.kind !== "Opening"
  );
  const doc = list.find((d) => d.id === selected);
  const show = (id: string) => {
    setMode("");
    select(id);
  };
  const choose = (m: string) => {
    select("");
    setMode(m);
  };
  const billing = area === "Billing";
  const kinds = billing
    ? ["Bill", "Credit", "External invoice"]
    : [
        "Opening",
        "Customer receipt",
        "Supplier payment",
        "Expense",
        "Refund",
        "Transfer",
      ];
  const balances = new Map<string, bigint>();
  for (const d of list.filter((d) => d.outstanding !== null)) {
    const key =
      (d.kind === "Bill" ? "Supplier · " : "Customer · ") + d.partyName;
    balances.set(
      key,
      (balances.get(key) ?? 0n) + BigInt(d.outstanding!.replace(".", "")),
    );
  }
  return (
    <>
      <div className="heading">
        <h1>{area}</h1>
        {billing && manage && (
          <button className="secondary" onClick={() => choose("Setup")}>
            Invoicing setup
          </button>
        )}
      </div>
      {(area !== "Cash Flow" || selected) && <QueryStatus label="Finance documents" query={docs} />}
      {(billing || selected) && <QueryStatus label="Finance setup" query={settings} />}
      {selected && !docs.data ? null : doc ? (
        <>
          <button className="back" onClick={() => show("")}>
            Back to {area}
          </button>
          <DocumentView
            key={doc.id}
            {...{
              org,
              manage, rights,
              doc,
              list,
              settings: settings.data,
              show,
              openSale,
              openReceipt,
            }}
          />
        </>
      ) : mode === "Setup" ? (
        <>
          <button className="back" onClick={() => choose("")}>
            Back to Billing
          </button>
          {settings.data && <InvoicingSetup owner={owner} org={org.id} items={items} data={settings.data} />}
        </>
      ) : mode ? (
        <>
          <button className="back" onClick={() => choose("")}>
            Back to {area}
          </button>
          <Entry
            key={mode}
            org={org}
            kind={mode}
            docs={list}
            done={(d) => show(d.id)}
          />
        </>
      ) : (
        <>
          {docs.data && area !== "Cash Flow" && (!rights || rights.includes("finance.draft")) && (
            <div className="actions">
              {kinds.map((k) => (
                <button className="secondary" key={k} onClick={() => choose(k)}>
                  {k === "Bill" ? "Supplier bill" : k}
                </button>
              ))}
            </div>
          )}
          {area === "Cash & Bank" && (documentsCurrent || awaiting.length > 0)
            && (manage || rights?.includes("finance.reconcile")) && (
            <details className="panel"><summary>Awaiting reconciliation ({awaiting.length})</summary>
              {awaiting.map(d=>
                <p key={d.id}><button className="link" onClick={()=>show(d.id)}>Review {d.reference}</button> · {d.kind} · {d.currency} {d.amount}</p>)}
            </details>
          )}
          {billing && (documentsCurrent || balances.size > 0) && (
            <section className="panel">
              <h2>Outstanding balances</h2>
              {!balances.size && <p>No outstanding balances.</p>}
              {Array.from(balances).map(([name, cents]) => (
                <p className="row" key={name}>
                  <strong>{name}</strong>
                  <span>
                    {org.currency} {formatMinor(cents)}
                  </span>
                </p>
              ))}
            </section>
          )}
          {!billing && (
            <section className="panel">
              <h2>
                {area === "Cash Flow"
                  ? "Operational cash flow"
                  : "Account balances"}
              </h2>
              {area === "Cash Flow" && (
                <div className="grid">
                  <label>
                    From
                    <input
                      type="date"
                      value={from}
                      onChange={(e) => setFrom(e.target.value)}
                    />
                  </label>
                  <label>
                    Through
                    <input
                      type="date"
                      value={to}
                      onChange={(e) => setTo(e.target.value)}
                    />
                  </label>
                </div>
              )}
              <QueryStatus label={area === "Cash Flow" ? "Cash flow" : "Account balances"} query={flow} />
              {flow.data && <div className="grid">
                {Object.entries(
                  area === "Cash Flow"
                    ? {
                        Opening: flow.data.opening,
                        Inflows: flow.data.inflow,
                        Outflows: flow.data.outflow,
                        Closing: flow.data.closing,
                      }
                    : flow.data.balances,
                ).map(([k, v]) => (
                  <div key={k}>
                    <small>{k}</small>
                    <h3>
                      {org.currency} {v}
                    </h3>
                  </div>
                ))}
              </div>}
              {area === "Cash Flow" && flow.data && (
                <table>
                  <thead>
                    <tr>
                      {[
                        "Payment date",
                        "Transaction",
                        "Reference",
                        "Account",
                        "Movement",
                      ].map((x) => (
                        <th key={x}>{x}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {flow.data.rows.map((r) => (
                      <tr key={r.id}>
                        <td>{r.document.effective.slice(0, 10)}</td>
                        <td>{r.document.kind}</td>
                        <td>
                          <button
                            className="link"
                            onClick={() => show(r.documentId)}
                          >
                            {r.document.reference}
                          </button>
                        </td>
                        <td>{r.account}</td>
                        <td>{r.amount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )}
          {billing && <QueryStatus label="Receipt evidence" query={evidence} />}
          {billing && !!evidence.data?.length && (
            <section className="panel">
              <h2>Receipt matching</h2>
              <table>
                <thead>
                  <tr>
                    {[
                      "Receipt",
                      "SKU",
                      "Original cost",
                      "Eligible units",
                      "Net matched cost",
                      "Difference",
                      "Sources",
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {evidence.data.map((r) => (
                    <tr key={r.receiptId}>
                      <td>
                        <button
                          className="link"
                          onClick={() => openReceipt(r.receiptId)}
                        >
                          {r.reference}
                        </button>
                      </td>
                      <td>{r.sku}</td>
                      <td>{r.original}</td>
                      <td>{r.eligible}</td>
                      <td>{r.knownCost}</td>
                      <td>
                        {r.difference} {r.unresolved && " · unresolved tax"}
                      </td>
                      <td>
                        {r.documents.map((d) => (
                          <button
                            key={d.id}
                            className="link"
                            onClick={() => show(d.id)}
                          >
                            {d.reference}
                          </button>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          {docs.data && area !== "Cash Flow" && (
            <section className="panel">
              <h2>{billing ? "Billing documents" : "Cash transactions"}</h2>
              <table>
                <thead>
                  <tr>
                    {[
                      "Reference",
                      "Type",
                      "Date",
                      "Status",
                      "Amount",
                      "Outstanding",
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list
                    .filter(
                      (d) =>
                        billing ===
                        [
                          "Bill",
                          "Credit",
                          "Invoice",
                          "External invoice",
                        ].includes(d.kind),
                    )
                    .map((d) => (
                      <tr key={d.id}>
                        <td>
                          <button className="link" onClick={() => show(d.id)}>
                            {d.number ?? d.reference}
                          </button>
                        </td>
                        <td>{d.kind}</td>
                        <td>{d.effective.slice(0, 10)}</td>
                        <td>
                          {d.postedAt
                            ? d.kind === "Invoice" &&
                              !d.shipmentId &&
                              !d.resolvedAt
                              ? "Awaiting dispatch"
                              : "Posted"
                            : "Draft"}
                        </td>
                        <td>
                          {d.postedAt || d.kind === "Invoice" ? d.amount : "—"}
                        </td>
                        <td>{d.outstanding ?? "—"}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </>
  );
}
const eventLabels: Record<string, string> = {
  "finance.review.decided": "Approval decision recorded",
  "finance.review.sole_owner": "Owner self-posting recorded",
  "finance.evidence.discrepancy": "Evidence amount discrepancy",
  "finance.evidence.matched": "Evidence matched",
  "finance.draft.created": "Draft created",
  "finance.draft.revised": "Draft revised",
  "finance.posted": "Document posted",
  "finance.dispatched": "Dispatch posted",
  "finance.dispatch.failed": "Dispatch failed",
  "finance.dispatch.resolved": "Dispatch resolved",
  "finance.irp.lookup": "Registration lookup requested",
  "finance.irp.submission.started": "Registration submission started",
  "finance.irp.cancellation.confirmed": "Registration cancellation confirmed",
  "finance.irp.absence.confirmed": "Provider confirmed absence of registration",
};

function DocumentView({
  org,
  manage,
  rights,
  doc: d,
  list,
  settings,
  show,
  openSale,
  openReceipt,
}: {
  org: Org;
  manage: boolean;
  rights?:string[];
  doc: Doc;
  list: Doc[];
  settings?: Setup;
  show: (id: string) => void;
  openSale: (id: string) => void;
  openReceipt: (id: string) => void;
}) {
  const write = useWrite(org.id);
  const [actualDate, setActualDate] = useState(d.effective.slice(0, 10));
  const path = "finance/documents/" + d.id;
  const detail = useRead<Doc>(path, org.id);
  const [editing,setEditing]=useState(false);
  const approval = detail.data?.approval;
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  async function download() {
    if (!detail.data) return;
    setDownloading(true);
    setDownloadError("");
    try {
      const { downloadInvoice } = await import("./invoicePdf");
      await downloadInvoice(detail.data);
    } catch {
      setDownloadError("Could not download the invoice PDF. Try again.");
    } finally {
      setDownloading(false);
    }
  }
  if (editing && !d.postedAt) return <Entry org={org} kind={d.kind} docs={list} draft={d} done={()=>setEditing(false)}/>;
  const s = d.snapshot,
    invoice = d.kind === "Invoice";
  const linked = list.filter(
    (o) => o.sourceId === d.id || o.lines.some((l) => l.sourceId === d.id),
  );
  return (
    <>
      <article className="panel printable">
        {invoice && !d.postedAt && <span className="status">Draft</span>}
        {invoice ? (
          <>
            <div className="invoice-heading">
              <div>
                <h2>Invoice</h2>
                <strong>{d.number ?? d.reference}</strong>
                {(s.environment === "Local verification" || s.environment === "Sandbox") && <small>Test copy</small>}
              </div>
              <div>
                <small>Invoice date</small>{d.effective.slice(0, 10)}
                <small>Sales order</small>{s.order}
              </div>
            </div>
            <div className="invoice-parties">
              <div>
                <small>From</small><strong>{s.registration?.address?.legalName || s.seller}</strong>
                {s.registration?.address && <div>{s.registration.address.address}, {s.registration.address.city} {s.registration.address.pin}</div>}
                {s.registration && <div>Seller registration {s.registration.registration}</div>}
              </div>
              <div>
                <small>Bill to</small><strong>{s.buyer?.legalName || s.customer || d.partyName}</strong>
                {s.buyer && <div>{s.buyer.address}, {s.buyer.city} {s.buyer.pin}<br />GSTIN {s.buyer.gstin}</div>}
                {s.place && <div>Place of supply {s.place}</div>}
              </div>
            </div>
            {detail.data?.events?.some((e) => e.action === "finance.irp.cancellation.confirmed")
              ? <p>IRP registration cancelled by provider</p>
              : d.registrationState && <p>IRP status · {d.registrationState}</p>}
            {d.registrationResponse?.qrImage && (
              <img
                width="140"
                height="140"
                alt="Signed registration QR"
                src={d.registrationResponse.qrImage}
              />
            )}
            {d.irn && (
              <p>
                {s.environment === "Live" ? "Live" : "Sandbox"} IRN {d.irn} ·
                Acknowledgement {d.registrationResponse?.AckNo}
              </p>
            )}
            <p>{s.basis} price · Amounts in {d.currency}</p>
            <table className="invoice-lines">
              <thead>
                <tr>
                  {[
                    "Item",
                    "Units",
                    "Unit price",
                    "Taxable",
                    "Tax",
                    "Total",
                  ].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.lines?.map((l) => (
                  <tr key={l.sourceId}>
                    <td>
                      {l.description} · {l.sku}
                      {l.classification && (
                        <small>
                          Classification {l.classification} · {l.code} ·{" "}
                          {l.treatment}
                        </small>
                      )}
                    </td>
                    <td>
                      {l.quantity} {l.unit}
                    </td>
                    <td>{l.unitPrice}</td>
                    <td>{l.taxable}</td>
                    <td>
                      {l.tax}
                      {l.components.map((c) => (
                        <small key={c.name}>
                          {c.name} {c.rate}% · {c.amount}{" "}
                        </small>
                      ))}
                    </td>
                    <td>{l.amount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="invoice-totals">
              <div>Taxable amount <span>{s.taxable}</span></div>
              <div>Tax <span>{s.tax}</span></div>
              <div>Round-off <span>{s.roundOff}</span></div>
              <h3>Invoice total <span>{d.currency} {s.amountDue}</span></h3>
              {d.outstanding !== null && (
                <strong className="screen-only invoice-outstanding">
                  Outstanding <span>{d.currency} {d.outstanding}</span>
                </strong>
              )}
            </div>
            {s.problems?.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </>
        ) : (
          <>
            <div className="heading">
              <h2>{d.number ?? d.reference}</h2>
              <span className="status">{d.postedAt ? "Posted" : "Draft"}</span>
            </div>
            {d.kind === "Transfer" && d.input.account ? (
              <>
                <h3>{d.currency} {d.input.amount} from {d.input.account} to {transferDestination(d.input.account)}</h3>
                <p>Effective date · {d.effective.slice(0, 10)}</p>
              </>
            ) : (
              <>
                <p>{d.kind} · {d.effective.slice(0, 10)} · {d.partyName ?? s.customer ?? d.reference}</p>
                {d.postedAt && <h3>{d.currency} {d.amount}</h3>}
              </>
            )}
            {d.kind === "Bill" && d.postedAt && (
              <p>
                Original receipt cost {s.originalCost} · Known billed cost{" "}
                {s.knownCost} · Difference {s.variance} · Unmatched{" "}
                {s.unmatched} · Unresolved tax {s.unresolvedTax}
              </p>
            )}
            {d.entries.map((e) => (
              <p key={e.account}>
                {e.account} · {d.currency} {e.amount}
              </p>
            ))}
            {d.lines.map((l) => (
              <p key={l.id}>
                {d.kind === "Bill" ? (
                  <button
                    className="link"
                    onClick={() => openReceipt(l.sourceId)}
                  >
                    Receipt · {l.evidence.sku}
                  </button>
                ) : list.some((o) => o.id === l.sourceId) ? (
                  <button className="link" onClick={() => show(l.sourceId)}>
                    {l.evidence.number}
                  </button>
                ) : (
                  l.evidence.reason
                )}{" "}
                · {l.quantity ? l.quantity + " units · " : ""}
                {d.currency} {l.amount}
              </p>
            ))}
            {!d.postedAt && d.input.account && d.kind !== "Transfer" && <section>
              <p>Account · {d.input.account}</p>
              {d.input.amount && <p>Amount · {d.currency} {d.input.amount}</p>}
              {(d.input.allocations ?? (d.sourceId ? [{sourceId:d.sourceId,amount:d.input.amount}] : [])).map(a=>{
                const source = list.find(item=>item.id===a.sourceId);
                return source && <p key={source.id}><button className="link" onClick={()=>show(source.id)}>{source.partyName} · {source.number ?? source.reference}</button> · {d.currency} {a.amount}</p>;
              })}
            </section>}
            <details open={!d.postedAt && !d.input.account}>
              <summary>Entered details</summary>
              <pre>{JSON.stringify(d.input, null, 2)}</pre>
            </details>
          </>
        )}
      </article>
      <section className="panel">
        <h2>Source and posting</h2>
        {invoice && (d.orderId || linked.length > 0) && <h3>Related documents</h3>}
        <div className="finance-source-links">
          {d.orderId && (
            <button className="link" onClick={() => openSale(d.orderId!)}>
              Sales order {s.order}
            </button>
          )}
          {d.sourceId && (
            <button className="link" onClick={() => show(d.sourceId!)}>
              Source ·{" "}
              {list.find((o) => o.id === d.sourceId)?.number ??
                list.find((o) => o.id === d.sourceId)?.reference}
            </button>
          )}
          {linked.map((o) => (
            <button className="link" key={o.id} onClick={() => show(o.id)}>
              {o.kind} · {o.reference}
              {invoice && o.postedAt && o.kind === "Customer receipt" && (
                <> · {d.currency} {formatMinor(o.lines.filter(line => line.sourceId === d.id)
                  .reduce((sum, line) => sum + (minor(line.amount) ?? 0n), 0n))} applied</>
              )}
            </button>
          ))}
        </div>
        {invoice && !d.postedAt && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = fields(e.currentTarget);
              write.mutate({
                path,
                method: "PUT",
                body: {
                  ...d.input,
                  kind: "Invoice",
                  reference: d.reference,
                  requestId: d.requestId,
                  registration: f.registration,
                  buyer: f.gstin
                    ? {
                        gstin: f.gstin,
                        state: f.state,
                        legalName: f.legalName,
                        address: f.address,
                        city: f.city,
                        pin: f.pin,
                      }
                    : undefined,
                  place: f.place || undefined,
                  basis: f.basis || undefined,
                  customerTreatment: f.customerTreatment || undefined,
                  lines: d.input.lines?.map((l) => ({
                    ...l,
                    override: f["override" + l.lineId] || undefined,
                    reason: f["reason" + l.lineId] || undefined,
                  })),
                },
              });
            }}
          >
            <div className="grid">
              <label>
                Seller registration
                <select name="registration" defaultValue={d.input.registration}>
                  {settings?.profile?.jurisdiction.registrations.map((r) => (
                    <option key={r.registration}>{r.registration}</option>
                  ))}
                </select>
              </label>
              <label>
                Place of supply
                <input
                  name="place"
                  pattern="[0-9]{2}"
                  defaultValue={d.input.place}
                />
              </label>
              <label>
                Customer treatment
                <select
                  name="customerTreatment"
                  defaultValue={d.input.customerTreatment ?? ""}
                >
                  <option value="">Choose treatment</option>
                  <option>Domestic</option>
                  <option>Unsupported</option>
                </select>
              </label>
              <label>
                Price basis
                <select
                  name="basis"
                  disabled={!manage || (!!s.basis && !d.input.basis)}
                  defaultValue={s.basis ?? ""}
                >
                  <option value="">Confirm basis</option>
                  <option>Inclusive</option>
                  <option>Exclusive</option>
                </select>
              </label>
            </div>
            {(settings?.profile?.jurisdiction.irp === "Required" ||
              settings?.profile?.jurisdiction.mode === "Live GST") && (
              <fieldset>
                <legend>Registered buyer</legend>
                <div className="grid">
                  {(
                    [
                      "gstin",
                      "state",
                      "legalName",
                      "address",
                      "city",
                      "pin",
                    ] as const
                  ).map((k) => (
                    <label key={k}>
                      {k}
                      <input name={k} defaultValue={d.input.buyer?.[k]} />
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {manage &&
              !!settings?.codes.length &&
              d.input.lines?.map((l, i) => (
                <div className="grid" key={l.lineId}>
                  <label>
                    Line {i + 1} tax correction
                    <select
                      name={"override" + l.lineId}
                      defaultValue={l.override}
                    >
                      <option value="">Proposed code</option>
                      {settings.codes.map((c) => (
                        <option key={c.id} value={c.code}>
                          {c.code}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Correction reason
                    <input name={"reason" + l.lineId} defaultValue={l.reason} />
                  </label>
                </div>
              ))}
            <button className="secondary" disabled={write.isPending}>
              Refresh draft for review
            </button>
          </form>
        )}
        {approval && <section><h3>Payment approval</h3>
          <p>{approval.approved ? "Approved" : approval.decision === "Rejected" ? "Rejected · "+d.review?.reason : approval.soleOwner ? "Sole-owner posting permitted" : "Awaiting independent approval"}</p>
          {approval.canReview && approval.decision !== "Rejected" && !approval.approved && <form onSubmit={e=>{
            e.preventDefault();const f=fields(e.currentTarget);
            write.mutate({path:path+"/review",body:{fingerprint:d.fingerprint,...f}});
          }}><label>Decision<select name="decision"><option>Approved</option><option>Rejected</option></select></label>
            <label>Review reason (required for rejection)<input name="reason"/></label>
            <button disabled={write.isPending}>Record decision</button></form>}
        </section>}
        {!d.postedAt && ["Transfer","Supplier payment","Refund"].includes(d.kind) && (!rights||rights.includes("finance.draft")) &&
          <button className="secondary" onClick={()=>setEditing(true)}>Revise draft</button>}
        {d.postedAt && d.entries.length>0 && d.kind!=="Opening" && <section><h3>Reconciliation</h3>
          <p>{d.reconciliation ? "Reconciled" : "Awaiting evidence"}</p>
          {d.reconciliation && <p>{[d.reconciliation.statementRef,d.reconciliation.cashRef].filter(Boolean).join(" · ")} · {new Date(d.reconciliation.at).toLocaleString()}</p>}
          {(manage||rights?.includes("finance.reconcile")) && <details className="evidence-action" key={d.reconciliation?.revision??0}><summary>{d.reconciliation?"Correct evidence":"Match evidence"}</summary>
            <form onSubmit={e=>{e.preventDefault();write.mutate({path:path+"/reconcile",body:{...fields(e.currentTarget),revision:d.reconciliation?.revision??0}})}}>
              {d.entries.some(v=>v.account==="Bank") && <label>Bank statement line reference<input name="statementRef" required defaultValue={d.reconciliation?.statementRef??""}/></label>}
              {d.entries.some(v=>v.account==="Cash") && <label>Cash record or deposit slip<input name="cashRef" required defaultValue={d.reconciliation?.cashRef}/></label>}
              <label>Signed amount on {d.entries.some(v=>v.account==="Bank")?"bank statement":"cash record"} ({d.currency})<input name="amount" type="number" step=".01" required/></label>
              {d.reconciliation && <label>Correction reason<input name="reason" required/></label>}
              <button disabled={write.isPending}>Confirm evidence match</button>
            </form></details>}
        </section>}
        <div className="actions">
          {(manage || d.kind==="Customer receipt" && rights?.includes("finance.receiptPost")) && !d.postedAt && (
            <button
              disabled={write.isPending || !detail.data || !!approval && !approval.approved && (!approval.soleOwner || approval.decision==="Rejected")}
              onClick={() =>
                write.mutate({
                  path: path + "/post",
                  body: { fingerprint: d.fingerprint },
                })
              }
            >
              {invoice
                ? s.environment === "Live"
                  ? "Issue invoice"
                  : "Issue verification invoice"
                : "Post " + d.kind.toLowerCase()}
            </button>
          )}
          {invoice && d.postedAt && (
            <>
              <button disabled={!detail.data || downloading} onClick={download}>Download PDF</button>
              {downloadError && <p role="alert">{downloadError}</p>}
              <button className="secondary" onClick={() => window.print()}>
                Print invoice / PDF
              </button>
              <small>For a clean PDF, turn off headers and footers in the print dialog.</small>
              {!d.shipmentId && !d.resolvedAt && (
                <>
                  <label>
                    Actual dispatch date
                    <input
                      type="date"
                      min={d.effective.slice(0, 10)}
                      value={actualDate}
                      onChange={(e) => setActualDate(e.target.value)}
                    />
                  </label>
                  <button
                    disabled={write.isPending || !actualDate}
                    onClick={() =>
                      write.mutate(
                        {
                          path: path + "/dispatch",
                          body: { effective: actualDate },
                        },
                        { onError: () => void detail.refetch() },
                      )
                    }
                  >
                    Post billed dispatch
                  </button>
                </>
              )}
            </>
          )}
        </div>
        {invoice && d.postedAt && d.registrationPayload != null && (
          <details className="finance-registration">
            <summary>Registration values</summary>
            <pre>{JSON.stringify(d.registrationPayload, null, 2)}</pre>
          </details>
        )}
        {manage && d.irn && !d.resolvedAt && (
          <button
            className="secondary"
            disabled={write.isPending}
            onClick={() =>
              write.mutate({ path: path + "/register", body: { irn: d.irn } })
            }
          >
            Check provider cancellation status
          </button>
        )}
        {manage && d.registrationState === "Awaiting submission" && (
          <button
            disabled={write.isPending}
            onClick={() => write.mutate({ path: path + "/register" })}
          >
            Submit to authorised{" "}
            {s.environment === "Live" ? "live IRP" : "sandbox"}
          </button>
        )}
        {manage && d.registrationState === "Reconciliation required" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              write.mutate({
                path: path + "/register",
                body: fields(e.currentTarget),
              });
            }}
          >
            <label>
              Provider IRN
              <input name="irn" required pattern="[a-f0-9]{64}" />
            </label>
            <button>
              Reconcile {s.environment === "Live" ? "live" : "sandbox"}{" "}
              registration
            </button>
          </form>
        )}
        {manage && d.registrationState === "Reconciliation required" && (
          <details>
            <summary>Provider confirmed no registration exists</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                write.mutate({
                  path: path + "/registration-absent",
                  body: fields(e.currentTarget),
                });
              }}
            >
              <label>
                Provider confirmation reference
                <input required name="reference" />
              </label>
              <button>Record confirmation and permit retry</button>
            </form>
          </details>
        )}
        {invoice && d.postedAt && (
          <p>
            {d.resolvedAt
              ? "Resolved by credit"
              : d.shipmentId
                ? "Dispatched · " + d.reference
                : "Issued · awaiting dispatch"}
          </p>
        )}
        {invoice &&
          manage &&
          d.postedAt &&
          !d.resolvedAt &&
          linked.some((o) => o.kind === "Credit" && o.postedAt) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                write.mutate({
                  path: path + "/resolve",
                  body: fields(e.currentTarget),
                });
              }}
            >
              <label>
                Resolution reason
                <input required name="reason" />
              </label>
              <button>Resolve fully credited dispatch</button>
            </form>
          )}
        {write.error && <p role="alert">{write.error.message}</p>}
        {detail.data?.events?.length ? (
          <>
            <h3>Posting history</h3>
            <ul className="finance-history">
              {detail.data.events.map((e) => (
                <li key={e.id}>
                  <strong>{e.action === "finance.posted" && invoice ? "Invoice issued" : eventLabels[e.action] ?? e.action}</strong>
                  {e.changes?.decision && <span>{e.changes.decision}</span>}
                  {e.changes?.reason && <span>{e.changes.reason}</span>}
                  <small>{e.actor.name} · {new Date(e.at).toLocaleString()}</small>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>
    </>
  );
}
