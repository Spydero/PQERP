"use client";
import { useState } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
} from "@tanstack/react-query";
import { api, useRead, type Membership, type Sku } from "../lib/api";
import { SignIn } from "../views/auth/SignIn";
import { AccessHistory } from "../views/organization/AccessHistory";
import { Setup, Members } from "../views/organization/Setup";
import { Catalog } from "../views/catalog/Catalog";
import { Inventory } from "../views/inventory/Inventory";
import {
  Receipts,
  ReceiptDetail,
  ReceiptForm,
} from "../views/inventory/Receipts";

import { Issues, IssueDetail, IssueForm } from "../views/inventory/Issues";

import { Warehouses } from "../views/organization/Warehouses";
import { Transfers, TransferDetail, TransferForm } from "../views/inventory/Transfers";

import { Icon, type IconName } from "../views/workspace/Icon";

import { Sales, SaleDetail } from "../views/sales/Sales";
import { Purchasing, OrderDetail } from "../views/purchasing/Purchasing";

import { Roles } from "../views/organization/Roles";
import { Finance } from "../views/finance/Finance";
import { Valuation } from "../views/finance/Valuation";
import { Reports, type Selection } from "../views/reports/Reports";
import { Replenishment } from "../views/replenishment/Replenishment";
type Tab = "Replenishment" | "Reports" | "Inventory at cost" | "Roles & approvals" | "Billing" | "Cash & Bank" | "Cash Flow" | "Sales" | "Sales order" | "Purchasing" | "Order" | "Access history" | "Transfers" | "Transfer" | "New transfer" | "Warehouses" |
  "Inventory" | "Catalog" | "Receipts" | "Members" | "Receive" | "Receipt" | "Issues" | "Issue" | "New issue";
function Workspace({ membership }: { membership: Membership }) {
  const org = membership.organization;
  const entryOrg = { ...org, warehouses: org.warehouses.filter(w => w.active) };
  const manage = membership.role !== "Operator";
  const rights = membership.accessRole?.rights;
  const may = (right:string) => !rights || rights.includes(right);
  const canPlan = ["inventory.view","sales.view","purchasing.view"].every(may);
  const valuationView=rights ? rights.includes("finance.valuationView") || rights.includes("finance.valuationClose") : manage;
  const home: Tab = may("inventory.view") ? "Inventory" : may("finance.view") ? "Billing" :
    may("sales.view") ? "Sales" : may("purchasing.view") ? "Purchasing" : "Catalog";
  const [tab, showTab] = useState<Tab>(home);
  const [planningVisited,visitPlanning] = useState(false);
  const [reportSelection, selectReport] = useState<Selection>({area:"Operations",report:"",filters:{}});
  const [selected, select] = useState("");
  const [financeId,setFinanceId]=useState("");
  const [order, setOrder] = useState("");
  const [focus, setFocus] = useState({line:"",delivery:""});
  const [receipt, setReceipt] = useState("");
  const [transfer, setTransfer] = useState("");
  const [valuationEntry,setValuationEntry]=useState("");
  const [issue, setIssue] = useState("");
  const [selectedWarehouse, selectWarehouse] = useState(entryOrg.warehouses[0].id);
  const warehouse = org.warehouses.find((w) => w.id === selectedWarehouse)?.id ?? org.warehouses[0].id;
  const entryWarehouse = entryOrg.warehouses.find(w => w.id === warehouse)?.id ?? entryOrg.warehouses[0].id;
  const [cutoff, setCutoff] = useState("");
  const inventoryTab = [
    "Inventory", "Receipts", "Receipt", "Receive", "Issues", "Issue", "New issue",
    "Transfers", "Transfer", "New transfer", "Warehouses",
  ].includes(tab);
  const stockOptions = inventoryTab || (tab === "Reports" && may("inventory.view"));
  const canList = may(stockOptions ? "inventory.view" : "catalog.view");
  const options = useRead<Sku[]>(stockOptions ? "inventory/skus" : "catalog/skus", org.id, canList);
  const items = canList ? options.data ?? [] : [];
  const sku = items.some(item => item.id === selected) ? selected : items[0]?.id ?? "";
  const canCreateSku = may("catalog.view") && may("catalog.catalog");
  const canDraft = may("inventory.draft");
  const canPost = may("inventory.post");
  const snapshot = { financeId,order, focus, tab, selected, warehouse, cutoff, receipt, transfer, issue };
  const [history, setHistory] = useState<(typeof snapshot)[]>([]);
  function setTab(next: Tab) {
    if (next === tab) return;
    if (next === "Replenishment") visitPlanning(true);
    const leavingForm = ["Receive", "New transfer", "New issue"].includes(tab);
    if (!leavingForm) setHistory((previous) => [...previous, snapshot]);
    showTab(next);
  }
  function back() {
    const previous = history.at(-1);
    if (!previous) return;
    setHistory(history.slice(0, -1));
    showTab(previous.tab);
    select(previous.selected);
    selectWarehouse(previous.warehouse);
    setCutoff(previous.cutoff);
    setFinanceId(previous.financeId);
    setOrder(previous.order);
    setFocus(previous.focus);
    setReceipt(previous.receipt);
    setTransfer(previous.transfer);
    setIssue(previous.issue);
  }
  function openFinance(id:string){setFinanceId(id);setTab("Billing")}
  function openSale(id:string) { setOrder(id); setTab("Sales order"); }
  function openOrder(id:string, line="", delivery="") {
    setOrder(id);
    setFocus({line,delivery});
    setTab("Order");
  }
  function open(id: string) {
    setReceipt(id);
    setTab("Receipt");
  }
  function openTransfer(id: string) {
    setTransfer(id);
    setTab("Transfer");
  }
  function openIssue(id: string) {
    setIssue(id);
    setTab("Issue");
  }
  function stock(id: string, warehouseId?: string) {
    if (warehouseId) selectWarehouse(warehouseId);
    select(id);
    setTab("Inventory");
  }
  function receive() {
    setTab(items.length ? "Receive" : "Catalog");
  }
  return (
    <div className="workspace">
      <aside>
        <nav aria-label="Workspace">
        <strong className="navtitle">Workspace</strong>
        {(
          [
            "Inventory",
            "Catalog",
            "Purchasing",
            "Sales",
            "Receipts",
            "Issues",
            "Transfers",
            ...(membership.role !== "Operator" ? ["Warehouses", "Members"] : []),
          ] as (Tab & IconName)[]
        ).filter(t => may((t==="Catalog"?"catalog":t==="Purchasing"?"purchasing":t==="Sales"?"sales":"inventory")+".view")).map((t) => (
          <button
            key={t}
            aria-current={
              tab === t ||
              (t === "Sales" && tab === "Sales order") ||
              (t === "Purchasing" && tab === "Order") ||
              (t === "Members" && tab === "Access history") ||
              (t === "Receipts" && ["Receive", "Receipt"].includes(tab)) ||
              (t === "Transfers" && ["New transfer", "Transfer"].includes(tab)) ||
              (t === "Issues" && ["New issue", "Issue"].includes(tab))
                ? "page"
                : undefined
            }
            onClick={() => setTab(t)}
          >
            <Icon name={t} />{t}
          </button>
        ))}
        {canPlan && <button aria-current={tab==="Replenishment"?"page":undefined} onClick={()=>setTab("Replenishment")}><Icon name="Replenishment"/>Replenishment</button>}
        {(valuationView || ["inventory","sales","purchasing","finance"].some(m=>may(m+".view"))) && <button aria-current={tab==="Reports"?"page":undefined} onClick={()=>setTab("Reports")}><Icon name="Reports"/>Reports</button>}
        {membership.role==="Owner" && <button aria-current={tab==="Roles & approvals"?"page":undefined} onClick={()=>setTab("Roles & approvals")}><Icon name="Access"/>Roles &amp; approvals</button>}
        {may("finance.view") && <strong className="navtitle">Finance</strong>}
        {may("finance.view") && (["Billing","Cash & Bank","Cash Flow"] as const).map(t=><button key={t} aria-current={tab===t?"page":undefined} onClick={()=>{setFinanceId("");setTab(t)}}><Icon name={t}/>{t}</button>)}
        {valuationView && <button aria-current={tab==="Inventory at cost"?"page":undefined} onClick={()=>setTab("Inventory at cost")}><Icon name="Valuation"/>Valuation &amp; margin</button>}
        </nav>
        <div className="location">
          <Icon name="Warehouses" />
          <strong>{org.warehouses.find((w) => w.id === warehouse)?.name}</strong>
          <small>{org.timezone}</small>
        </div>
      </aside>
      <main>
        {history.length > 0 && <button className="back" onClick={back}><Icon name="Back" />Back</button>}
        {inventoryTab && !canList ? (
          <p>No inventory access assigned.</p>
        ) : canList && options.error ? (
          <section className="panel">
            <p role="alert">{options.error.message}</p>
            <button disabled={options.isFetching} onClick={() => void options.refetch()}>
              {stockOptions ? "Retry inventory" : "Retry catalogue"}
            </button>
          </section>
        ) : canList && !options.data ? (
          <p role="status">{stockOptions ? "Loading inventory…" : "Loading catalogue…"}</p>
        ) : (
          <>
            {tab === "Inventory" && (
              <Inventory key={JSON.stringify([sku, warehouse, cutoff])}
                manage={manage || !!rights?.includes("inventory.stockControl")}
                org={org} initialEntry={valuationEntry}
                items={items}
                sku={sku}
                select={select}
                open={open}
                receive={receive}
                issue={() => setTab("New issue")}
                transfer={() => setTab("New transfer")}
                openTransfer={openTransfer}
                openIssue={openIssue}
                warehouseId={warehouse}
                selectWarehouse={selectWarehouse}
                cutoff={cutoff}
                setCutoff={setCutoff}
                canCreateSku={canCreateSku} canDraft={canDraft}
                create={() => setTab("Catalog")}
              />
            )}
            {tab === "Catalog" && !may("catalog.view") && <p>No workspace access assigned.</p>}
            {tab === "Catalog" && may("catalog.view") && (
              <Catalog org={org.id} items={items} canCreate={canCreateSku} open={may("inventory.view") ? stock : undefined} />
            )}
            {planningVisited && canPlan && <div hidden={tab!=="Replenishment"}><Replenishment key={org.id} org={org} manage={rights?rights.includes("inventory.stockControl"):manage} buy={may("purchasing.draft")} order={openOrder} sale={openSale} stock={stock}/></div>}
            {tab==="Reports" && <Reports org={org} items={items} may={may} valuation={valuationView} manage={rights?rights.includes("inventory.stockControl"):manage} selection={reportSelection} select={selectReport} open={s=>{
              if(s.kind==="Sale")openSale(s.id);
              if(s.kind==="Purchase")openOrder(s.id);
              if(s.kind==="Finance")openFinance(s.id);
              if(s.kind==="Receipt")open(s.id);
              if(s.kind==="Issue")openIssue(s.id);
              if(s.kind==="Transfer")openTransfer(s.id);
              if((s.kind==="Stock" || s.kind==="Entry") && s.skuId){setValuationEntry(s.kind==="Entry"?s.id:"");setCutoff("");stock(s.skuId,s.warehouseId)}
            }}/>}
            {tab==="Inventory at cost" && valuationView && <Valuation org={org} canViewStock={may("inventory.view")} canClose={rights?rights.includes("finance.valuationClose"):manage}
              openSource={(kind,id,skuId,warehouseId)=>{if(kind==="Entry" && skuId){setValuationEntry(id);setCutoff("");stock(skuId,warehouseId)} if(kind==="Finance")openFinance(id); if(kind==="Receipt")open(id); if(kind==="Issue")openIssue(id); if(kind==="Transfer")openTransfer(id)}}/>}
            {["Billing","Cash & Bank","Cash Flow"].includes(tab) && <Finance key={tab} org={org} area={tab} manage={manage} owner={membership.role==="Owner"} rights={rights} items={items} selected={financeId} select={setFinanceId} openSale={openSale} openReceipt={open}/>}
            {tab === "Sales" && <Sales org={org} admin={manage && !rights} edit={!rights || rights.includes("sales.draft")} items={items} open={openSale}/>}
            {tab === "Sales order" && <SaleDetail key={order} org={org} id={order} manage={manage || !!rights?.includes("sales.salesApproval")} openIssue={openIssue} openInvoice={openFinance}/>}
            {tab === "Purchasing" && <Purchasing org={org} items={items} open={openOrder}/>}
            {tab === "Order" && <OrderDetail key={order} id={order} org={org} manage={manage || !!rights?.includes("purchasing.purchaseApproval")} focus={focus} openReceipt={open}/>}
            {tab === "Receipts" && (
              <Receipts org={org} open={open} create={canDraft && (items.length || canCreateSku) ? receive : undefined} />
            )}
            {tab === "Receive" && (
              <>
                <h1>Receive stock</h1>
                <ReceiptForm org={entryOrg} items={items} sku={sku} warehouseId={entryWarehouse} open={open} />
              </>
            )}
            {tab === "Receipt" && (
              <ReceiptDetail canDraft={canDraft} canPost={canPost} returnRights={rights} openFinance={openFinance} openOrder={openOrder}
                manage={manage}
                key={receipt}
                org={org}
                id={receipt}
                items={items}
                viewStock={stock}
              />
            )}
            {tab === "Issues" && <Issues org={org} open={openIssue} create={() => setTab("New issue")} canCreate={canDraft && items.length > 0} />}
            {tab === "New issue" && <IssueForm org={entryOrg} items={items} skuId={sku} warehouseId={entryWarehouse} open={openIssue} cancel={back} />}
            {tab === "Issue" && <IssueDetail canDraft={canDraft} canPost={canPost} returnRights={rights} openFinance={openFinance} openSale={openSale} manage={manage} key={issue} org={org} id={issue} items={items} viewStock={stock} />}
            {tab === "Transfers" && <Transfers org={org} open={openTransfer} create={() => setTab("New transfer")} canCreate={canDraft && items.length > 0 && entryOrg.warehouses.length > 1} />}
            {tab === "New transfer" && <TransferForm org={entryOrg} items={items} skuId={sku} warehouseId={entryWarehouse} open={openTransfer} cancel={back} />}
            {tab === "Transfer" && <TransferDetail canDraft={canDraft} canPost={canPost} manage={manage} key={transfer} org={org} id={transfer} items={items} viewStock={stock} />}
            {tab === "Warehouses" && <Warehouses org={org} viewStock={(id) => stock(sku, id)} />}
            {tab === "Access history" && membership.role === "Owner" && <AccessHistory org={org} />}
            {tab === "Roles & approvals" && membership.role==="Owner" && <Roles org={org.id}/>}
            {tab === "Members" && <Members org={org.id} isOwner={membership.role === "Owner"} openHistory={() => setTab("Access history")} />}
          </>
        )}
      </main>
    </div>
  );
}
function WorkspaceLoadError({ error, retry }: { error: Error; retry: () => void }) {
  return <main>
    <p role="alert">{error.name === "TimeoutError" ? "The workspace request timed out." : error.message}</p>
    <button onClick={retry}>Try again</button>
  </main>;
}
function SessionWorkspace({ name, userId, staff }: { name: string; userId: string; staff: boolean }) {
  const list = useRead<Membership[]>("organizations");
  const [choice, setChoice] = useState("");
  const logout = useMutation({
    mutationFn: () => api("auth/sign-out", "", "POST"),
    onSuccess: () => window.location.reload(),
  });
  const member =
    list.data?.find((m) => m.organization.id === choice) ?? list.data?.[0];
  return (
    <>
      <header>
        <strong className="brand"><i aria-hidden="true"><Icon name="Inventory" /></i>PQERP</strong>
        {!!list.data?.length && (
          <select
            aria-label="Organization"
            value={
              choice === "new" ? "new" : (member?.organization.id ?? "new")
            }
            onChange={(e) => setChoice(e.target.value)}
          >
            {list.data.map((m) => (
              <option value={m.organization.id} key={m.organization.id}>
                {m.organization.name}
              </option>
            ))}
            {!staff && <option value="new">Create organization</option>}
          </select>
        )}
        <details>
          <summary><b className="avatar" aria-hidden="true">{name.trim().slice(0, 1)}</b>{name}<Icon name="Down" /></summary>
          <p>
            Account ID
            <br />
            <code>{userId}</code>
          </p>
        </details>
        <button
          className="secondary"
          disabled={logout.isPending}
          onClick={() => logout.mutate()}
        >
          Sign out
        </button>
      </header>
      {logout.error && <p role="alert">{logout.error.message}</p>}
      {list.error ? (
        <WorkspaceLoadError error={list.error} retry={() => list.refetch()} />
      ) : !list.data ? (
        <main>Loading organizations…</main>
      ) : choice === "new" && !staff ? (
        <main>
          <button className="back" onClick={() => setChoice(member?.organization.id ?? "")}><Icon name="Back" />Back</button>
          <Setup onCreated={setChoice} />
        </main>
      ) : !member ? (
        <main><section className="panel narrow"><h1>Organization access</h1>
          <p>For a staff login, contact your organization’s Owner or Admin.</p>
          {!staff && <button className="secondary" onClick={() => setChoice("new")}>Create an organization</button>}
        </section></main>
      ) : (
        <Workspace key={member.organization.id + member.role + (member.accessRole?.id??"") + (member.accessRole?.revision??"")} membership={member} />
      )}
    </>
  );
}
function App() {
  const session = useRead<{ user: { id: string; name: string; email: string } } | null>(
    "auth/get-session",
  );
  if (session.error) return <WorkspaceLoadError error={session.error} retry={() => session.refetch()} />;
  if (session.isPending) return <main>Loading workspace…</main>;
  return session.data ? (
    <SessionWorkspace
      key={session.data.user.id}
      name={session.data.user.name}
      staff={session.data.user.email.endsWith("@staff.invalid")}
      userId={session.data.user.id}
    />
  ) : (
    <SignIn />
  );
}
export default function Page() {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  );
}
