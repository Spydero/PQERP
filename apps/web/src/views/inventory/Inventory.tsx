import { useState } from "react";
import { EntryForm, EntryHistory, allEntryNames, entryNames } from "./StockControls";
import { issueReasons, useRead, type Stock, type Org, type Sku } from "../../lib/api";
export function Inventory({
  org, manage, initialEntry, canCreateSku, canDraft,
  items,
  sku,
  select,
  open,
  create,
  receive,
  issue,
  transfer,
  openTransfer,
  openIssue,
  warehouseId,
  selectWarehouse,
  cutoff,
  setCutoff,
}: {
  org: Org; manage: boolean; initialEntry?:string;
  canCreateSku: boolean;
  canDraft: boolean;
  items: Sku[];
  sku: string;
  select: (id: string) => void;
  open: (id: string) => void;
  create: () => void;
  receive: () => void;
  issue: () => void;
  transfer: () => void;
  openTransfer: (id: string) => void;
  openIssue: (id: string) => void;
  warehouseId: string;
  selectWarehouse: (id: string) => void;
  cutoff: string;
  setCutoff: (date: string) => void;
}) {
  const warehouse = org.warehouses.find((w) => w.id === warehouseId) ?? org.warehouses[0];
  const [form, setForm] = useState<{ kind: keyof typeof entryNames; movement?: Stock["movements"][number] }>();
  const [entryId, setEntryId] = useState(initialEntry ?? "");
  const query = new URLSearchParams({
    skuId: sku,
    warehouseId: warehouse.id,
    ...(cutoff ? { cutoff } : {}),
  });
  const stock = useRead<Stock>("inventory/stock?" + query, org.id, !!sku);
  const showCorrections = manage || stock.data?.movements.some(m => m.reversal);
  return (
    <>
      <div className="heading">
        <h1>Inventory</h1>
        <div className="actions">
          {(sku ? canDraft && warehouse.active : canCreateSku) && <button onClick={sku ? receive : create}>
            {sku ? "Receive stock" : "Create SKU"}
          </button>}
          {canDraft && sku && warehouse.active && org.warehouses.filter(w => w.active).length > 1 && <button className="secondary" onClick={transfer}>Transfer stock</button>}
          {canDraft && sku && warehouse.active && <button className="secondary" onClick={issue}>Issue stock</button>}
        </div>
      </div>
      {items.length === 0 ? (
        <section className="panel">
          <h2>No inventory yet</h2>
          {canCreateSku ? <p>Create your first SKU to receive stock.</p> : <p>No SKUs have been added to this organisation.</p>}
        </section>
      ) : (
        <>
          <div className="grid">
            <label>
              SKU
              <select value={sku} onChange={(e) => select(e.target.value)}>
                {items.map((s) => (
                  <option value={s.id} key={s.id}>
                    {s.code} · {s.product.name}
                  </option>
                ))}
              </select>
            </label>
            {org.warehouses.length > 1 && (
              <label>
                Warehouse
                <select value={warehouse.id} onChange={(e) => selectWarehouse(e.target.value)}>
                  {org.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}{w.active ? "" : " (inactive)"}</option>)}
                </select>
              </label>
            )}
            <label>
              Balance through
              <input
                type="date"
                value={cutoff}
                onChange={(e) => setCutoff(e.target.value)}
              />
            </label>
          </div>
          {stock.error ? <section className="panel">
            <p role="alert">Couldn’t load the stock balance and movement history for {items.find(item => item.id === sku)?.code} at {warehouse.name}. {stock.error.message}</p>
            <button className="secondary" disabled={stock.isFetching} onClick={() => stock.refetch()}>Retry inventory</button>
          </section> : <>
          <section className="balance">
            <span>On hand · {warehouse.name}</span>
            <strong>
              {stock.data ? stock.data.onHand.toLocaleString() : "…"}{" "}
              <small>{items.find((item) => item.id === sku)?.unit}</small>
            </strong>
            {!!stock.data?.held && <span>Returns Hold · {stock.data.held} {items.find(item=>item.id===sku)?.unit}</span>}
            {stock.data?.reserved !== undefined && <span>Reserved {stock.data.reserved} · Available {Math.max(0,stock.data.available!)}{stock.data.available! < 0 && " · Reservation shortage "+(-stock.data.available!)}</span>}
          </section>
          {manage && warehouse.active && <section className="panel"><h2>Stock controls</h2><div className="actions">
            {(["OPENING","COUNT","ADJUSTMENT"] as const).map(kind => <button key={kind} className="secondary" onClick={() => setForm({ kind })}>{entryNames[kind]}</button>)}
          </div></section>}
          {manage && warehouse.active && form && <EntryForm key={form.kind + (form.movement?.id ?? "")} org={org} skuId={sku} warehouse={warehouse}
            {...form} finish={id => { setForm(undefined); setEntryId(id); }} cancel={() => setForm(undefined)} />}
          <section className="panel">
            <h2>Movement history</h2>
            <table>
              <thead>
                <tr>
                  <th>Effective date</th>
                  <th>Quantity</th>
                  <th>Source</th>{showCorrections && <th>Correction</th>}
                </tr>
              </thead>
              <tbody>
                {stock.data?.movements.map((m) => (
                  <tr key={m.id}>
                    <td>{m.effectiveDate}</td>
                    <td>{m.quantity > 0 ? "+" : ""}{m.quantity}</td>
                    <td>
                      {m.entryId && <button className="link" onClick={() => setEntryId(m.entryId!)}>{allEntryNames[m.entry!.kind]} · {m.entry?.reason}</button>}
                      {m.receiptId && (
                        <button className="link" onClick={() => open(m.receiptId!)}>
                          {m.receipt?.reference || m.receiptId}
                        </button>
                      )}
                      {m.transferId && (
                        <button className="link" onClick={() => openTransfer(m.transferId!)}>
                          Transfer · {m.transferId}
                        </button>
                      )}
                      {m.issueId && m.issue && (
                        <button className="link" onClick={() => openIssue(m.issueId!)}>
                          Issue · {issueReasons[m.issue.reason]}
                        </button>
                      )}
                    </td>
                    {showCorrections && <td>{m.reversal ? <button className="link" onClick={() => setEntryId(m.reversal!.entryId)}>View reversal</button> :
                      manage && warehouse.active && !m.originalId && !m.entry?.returnId && <button className="secondary" aria-label={`Reverse movement ${m.quantity}`} onClick={() => setForm({ kind: "REVERSAL", movement: m })}>Reverse</button>}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            {stock.data?.movements.length === 0 && (
              <p>No posted movements for this selection.</p>
            )}
          </section>
          <EntryHistory org={org} skuId={sku} warehouseId={warehouse.id} cutoff={cutoff} selected={entryId} select={setEntryId} openSource={s => {
            if (s.receiptId) open(s.receiptId);
            if (s.issueId) openIssue(s.issueId);
            if (s.transferId) openTransfer(s.transferId);
            if (s.entryId) setEntryId(s.entryId);
          }} />
          </>}
        </>
      )}
    </>
  );
}
