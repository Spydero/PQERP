"""M5 worked examples through the same posting endpoints used by Finance."""
import os
from concurrent.futures import ThreadPoolExecutor

import pytest
import requests

from staff import create_operator
from test_finance import setup, sales_order, key, prepare, post, cash
from test_receipt_audit import workspace

REPORT = "/finance/valuation"
NOV = "2020-11-30"
DEC = "2020-12-31"


@pytest.fixture
def ledger(workspace):
    base, _, _ = workspace
    org = base("POST", "/organizations", json=dict(name="M5 " + key(), warehouse="Main", currency="INR", timezone="Asia/Kolkata"))
    def call(method, path, **kwargs):
        return base(method, path, headers={"X-Organization": org["id"]}, **kwargs)
    warehouse = next(m["organization"]["warehouses"][0] for m in call("GET", "/organizations") if m["organization"]["id"] == org["id"])
    sku = call("POST", "/catalog/skus", json=dict(name="Mug", code="MUG"))
    supplier = call("POST", "/purchasing/suppliers", json=dict(name="Supplier"))
    setup(call)
    return call, dict(skuId=sku["id"], warehouseId=warehouse["id"]), supplier["id"], org["id"]


def receive(ledger, units, cost, date="2020-11-02"):
    call, loc, supplier, _ = ledger
    order = call("POST", "/purchasing/orders", json=dict(reference=key(), supplierId=supplier, warehouseId=loc["warehouseId"],
        lines=[dict(skuId=loc["skuId"], ordered=units, price=cost)]))
    path = "/purchasing/orders/" + order["id"]
    call("POST", path+"/confirm", json={})
    data = dict(reference=key(), received=date, requestId=key(), lines=[dict(lineId=order["lines"][0]["id"], quantity=units, cost=cost)])
    first = call("POST", path+"/deliveries", json=data)
    assert first == call("POST", path+"/deliveries", json=data)
    return first["receipts"][0]["receiptId"]


def ship(ledger, units, date="2020-11-03"):
    call, loc, _, _ = ledger
    order = sales_order(call, loc, [(units+1, "175")])
    doc = post(call, prepare(call, "Invoice", effective=date, orderId=order["id"], lines=[dict(lineId=order["lines"][0]["id"], quantity=units)]))
    call("POST", "/finance/documents/"+doc["id"]+"/dispatch", json={})
    return doc


def report(call, through=DEC, **kwargs):
    return call("GET", REPORT, params=dict(through=through, **kwargs))


def values(r):
    return [(v["inventory"], v["cogs"], v["grossProfit"]) for v in r["results"]]


def token(r):
    return {k:r[k] for k in ("through", "evidenceAt", "version")}


def test_mixed_layers_after_freight_and_transfer(ledger):
    call, loc, supplier, _ = ledger
    first = receive(ledger, 10, "100")
    receive(ledger, 10, "120")
    ship(ledger, 10)
    initial = report(call)
    assert values(initial) == [("1200.00","1000.00","750.00"), ("1100.00","1100.00","650.00")]
    bill = cash(call, "Bill", effective="2020-12-01", supplierId=supplier, supplierTotal="1020",
        lines=[dict(receiptId=first, quantity=10, unitPrice="100", freight="20")])
    corrected = report(call)
    assert values(corrected) == [("1200.00","1020.00","730.00"), ("1110.00","1110.00","640.00")]
    assert corrected["adjustments"][0]["sourceId"] == bill["id"]
    impact=call("GET",REPORT+"/portions/"+corrected["adjustments"][0]["portion"],params={"through":DEC,"evidenceAt":corrected["evidenceAt"]})
    assert [(r["cogs"],r["inventory"]) for r in impact]==[("20.00","0.00"),("10.00","10.00")]
    dest = call("POST", "/organizations/warehouses", json={"name":"Outlet"})["id"]
    transfer = call("POST", "/inventory/transfers", json=dict(skuId=loc["skuId"],sourceId=loc["warehouseId"],destinationId=dest,quantity=3,transferred="2020-12-02"))
    path = "/inventory/transfers/"+transfer["id"]
    call("POST", path+"/post", json={"revision":1})
    assert values(report(call)) == values(corrected)
    move = call("GET", path)["movements"][0]
    call("POST","/inventory/entries",json=loc | dict(warehouseId=dest if move["quantity"]>0 else loc["warehouseId"],
        kind="REVERSAL",movementId=move["id"],effective="2020-12-03",requestId=key(),reason="Transfer correction"))
    call("PUT","/organizations/warehouses/"+dest+"/status",json={"active":False})
    assert values(report(call)) == values(corrected)
    assert report(call,evidenceAt=initial["evidenceAt"]) == initial


@pytest.mark.parametrize("signed",[False,True],ids=["open","closed"])
def test_provisional_close_then_partial_bills_credit_and_settlement(ledger,signed):
    call, _, supplier, _ = ledger
    receipt = receive(ledger, 10, "100")
    ship(ledger, 4)
    preview = report(call,NOV)
    assert values(preview) == [("600.00","400.00","300.00")]*2
    assert any("provisional" in n["message"] for n in preview["notices"])
    if signed:
        with ThreadPoolExecutor(2) as workers:
            a,b = workers.map(lambda _:call("POST", REPORT+"/close", json=token(preview)), range(2))
        assert a == b and a["close"]["closedBy"]
    bills = [cash(call, "Bill", effective="2020-12-01", supplierId=supplier, supplierTotal=str(q*105),
        lines=[dict(receiptId=receipt, quantity=q, unitPrice="105")]) for q in [6,4]]
    credit = cash(call, "Credit", effective="2020-12-02", sourceId=bills[0]["id"], portionId=bills[0]["lines"][0]["id"],
        amount="10", reason="Price correction", category="Price allowance")
    if signed:
        assert report(call,NOV) == a
        for end,start,figures in [(NOV,"2020-11-01",("600.00","400.00","0.00","0.00")),(DEC,"2020-12-01",("624.00","16.00","24.00","16.00"))]:
            selection={"from":start,"to":end,"evidenceAt":report(call,end)["evidenceAt"]}
            for suffix in ["","/summary","/export"]:
                rows=call("GET","/finance/reports/margin"+suffix,params=selection)["rows"]
                assert len(rows)==2
                assert [tuple(r["cells"][k] for k in ("inventory","cogs","forwardedInventory","forwardedCogs")) for r in rows]==[figures]*2
    else:
        assert report(call,NOV,evidenceAt=preview["evidenceAt"]) == preview
        assert values(report(call,NOV)) == [("624.00","416.00","284.00")]*2
    current = report(call)
    assert values(current) == [("624.00","416.00","284.00")]*2
    if signed:
        assert current["adjustmentDate"] == "2020-12-01"
        assert set(current["newSources"]) == {d["id"] for d in [*bills,credit]}
        for r in current["results"]:
            assert (r["forwarded"]["inventory"],r["forwarded"]["cogs"]) == ("24.00","16.00")
    for bill in bills:
        assert post(call,bill)["id"] == bill["id"]
    payment = cash(call,"Supplier payment",account="Bank",effective="2020-12-03",
        allocations=[dict(sourceId=bills[0]["id"],amount="620"),dict(sourceId=bills[1]["id"],amount="420")])
    call("POST","/finance/documents/"+payment["id"]+"/reconcile",json=dict(statementRef="Bank entry",amount="-1040",revision=0))
    assert report(call)["results"] == current["results"]
    assert report(call,evidenceAt=current["evidenceAt"]) == current
    call("POST",REPORT+"/close",json=token(current))
    after = report(call,"2021-01-31")
    assert all(v["forwarded"]["inventory"]=="0.00" and v["forwarded"]["cogs"]=="0.00" for v in after["results"])


def test_hold_writeoff_reversal_and_backdated_open_period(ledger):
    call,loc,_,_=ledger
    receive(ledger,8,"125")
    invoice=ship(ledger,3)
    cutoff=report(call,NOV)
    issue=next(r for r in cutoff["results"][0]["rows"] if r["kind"]=="Shipment")
    ret=call("POST","/returns/sources/"+issue["id"],json=dict(requestId=key(),quantity=2,reason="Inspect goods"))
    for action,n in [("HOLD",2),("RELEASE",1),("DISPOSE",1)]:
        call("POST","/returns/"+ret["id"]+"/post",json=dict(action=action,quantity=n,requestId=key(),effective="2020-11-04",reason="Inspection"))
    for r in report(call)["results"]:
        assert (r["inventory"],r["cogs"],r["loss"]) == ("750.00","125.00","125.00")
    cash(call,"Credit",effective="2020-11-04",sourceId=invoice["id"],portionId=invoice["lines"][0]["id"],
         quantity=2,amount="350",returnId=ret["id"],category="Goods return",reason="Inspected")
    now=report(call,NOV)
    assert values(now)==[("750.00","125.00","50.00")]*2
    call("POST",REPORT+"/close",json=token(now))
    receive(ledger,2,"75","2020-11-01")
    revised=report(call)
    assert len(revised["newSources"])==1
    assert report(call,NOV)["results"]==now["results"]
    assert all(r["period"]==r["forwarded"] for r in revised["results"])


def test_released_fifo_return_keeps_its_place_before_a_later_receipt(ledger):
    call, _, _, _ = ledger
    receive(ledger, 1, "100")
    ship(ledger, 1)
    shipment = next(row for row in report(call)["results"][0]["rows"] if row["kind"] == "Shipment")
    returned = call("POST", "/returns/sources/" + shipment["id"],
                    json=dict(requestId=key(), quantity=1, reason="Inspect mug"))
    path = "/returns/" + returned["id"] + "/post"
    call("POST", path, json=dict(action="HOLD", quantity=1, requestId=key(), effective="2020-11-04", reason="Inspection"))
    receive(ledger, 1, "120", "2020-11-05")
    call("POST", path, json=dict(action="RELEASE", quantity=1, requestId=key(), effective="2020-11-06", reason="Passed inspection"))
    ship(ledger, 1, "2020-11-07")
    fifo, average = report(call)["results"]
    assert (fifo["inventory"], fifo["cogs"]) == ("120.00", "100.00")
    assert (average["inventory"], average["cogs"]) == ("110.00", "110.00")


def test_missing_cost_and_access(ledger):
    call,loc,_,org=ledger
    entry=call("POST","/inventory/entries",json=loc|dict(kind="ADJUSTMENT",effective=NOV,quantity=1,requestId=key(),reason="Legacy opening lacks an invoice"))
    preview=report(call)
    assert any(n["blocking"] and n["sourceId"]==entry["id"] for n in preview["notices"])
    assert entry["id"] in call("POST",REPORT+"/close",json=token(preview),expected=409)["message"]
    base=os.environ["PQERP_TEST_URL"]+"/api"
    with requests.Session() as worker:
        create_operator(call,worker,base)
        worker.headers["X-Organization"]=org
        for path in [REPORT,REPORT+"/export"]:
            assert worker.get(base+path,params={"through":DEC}).status_code == 403
        assert worker.post(base+REPORT+"/close",json=token(preview)).status_code == 403


def test_shared_charge_allocations_and_unmatched_close(ledger):
    call,_,supplier,_=ledger
    first=receive(ledger,2,"100")
    second=receive(ledger,2,"120")
    ship(ledger,2)
    bill=cash(call,"Bill",effective="2020-12-02",supplierId=supplier,supplierTotal="461",sharedFreight="21",allocationBasis="By weight",
        lines=[dict(receiptId=first,quantity=2,unitPrice="100",freight="15"),dict(receiptId=second,quantity=2,unitPrice="120",freight="5")])
    preview=report(call)
    assert values(preview)==[("245.00","215.00","135.00"),("230.00","230.00","120.00")]
    assert {a["delta"] for a in preview["adjustments"]}=={"5","15"}
    assert any(n["blocking"] and n["sourceId"]==bill["id"] and "freightResidual" in n["message"] for n in preview["notices"])
    call("POST",REPORT+"/close",json=token(preview),expected=409)


def test_paise_and_same_day_reversed_issue(ledger):
    call,loc,_,_=ledger
    receive(ledger,3,"0.3333")
    for _ in range(2):
        direct=call("POST","/inventory/issues",json=loc|dict(quantity=1,issued="2020-11-02",reason="INTERNAL_USE"))
        call("POST","/inventory/issues/"+direct["id"]+"/post",json=dict(revision=1))
    preview=report(call)
    assert all((r["inventory"],r["loss"])==("0.33","0.67") for r in preview["results"])
    used=preview["results"][0]["rows"][-1]
    data=loc|dict(kind="REVERSAL",movementId=used["id"],requestId=key(),effective="2020-11-02",reason="Correct issue")
    assert call("POST","/inventory/entries",json=data)==call("POST","/inventory/entries",json=data)
    assert all((r["inventory"],r["loss"])==("0.67","0.33") for r in report(call)["results"])


def test_supplier_return_credit_and_trace(ledger):
    call,_,supplier,_=ledger
    receipt=receive(ledger,5,"100")
    bill=cash(call,"Bill",effective="2020-11-03",supplierId=supplier,supplierTotal="525",
        lines=[dict(receiptId=receipt,quantity=5,unitPrice="105")])
    move=call("GET","/inventory/receipts/"+receipt)["movement"]
    auth=call("POST","/returns/sources/"+move["id"],json=dict(quantity=1,requestId=key(),reason="Damaged delivery"))
    call("POST","/returns/"+auth["id"]+"/post",json=dict(action="DISPATCH",quantity=1,requestId=key(),effective="2020-11-04",reason="Sent back"))
    cash(call,"Credit",sourceId=bill["id"],portionId=bill["lines"][0]["id"],effective="2020-11-05",returnId=auth["id"],
        category="Goods return",quantity=1,amount="100",reason="Supplier accepted with deduction")
    current=report(call)
    assert all((r["inventory"],r["loss"])==("420.00","5.00") for r in current["results"])
    impact=call("GET",REPORT+"/portions/"+current["adjustments"][1]["portion"],params={"through":DEC,"evidenceAt":current["evidenceAt"]})
    assert all((r["inventory"],r["loss"])==("0.00","5.00") for r in impact)


def test_reverse_original_receipt_at_its_cost(ledger):
    call,loc,_,_=ledger
    receive(ledger,10,"100")
    receipt=receive(ledger,10,"120")
    source=call("GET","/inventory/receipts/"+receipt)
    call("POST","/inventory/entries",json=loc|dict(kind="REVERSAL",movementId=source["movement"]["id"],
        requestId=key(),effective="2020-11-03",reason="Reverse mistaken receipt"))
    assert values(report(call))==[("1000.00","0.00","0.00")]*2


def test_finance_reader_and_revocation(ledger):
    call,_,_,org=ledger
    base=os.environ["PQERP_TEST_URL"]+"/api"
    with requests.Session() as worker:
        user=create_operator(call,worker,base)
        worker.headers["X-Organization"]=org
        role=call("POST","/organizations/access/roles",json=dict(name="Valuation reader",rights=["finance.view","finance.valuationView"],revision=0))
        call("PUT","/organizations/access/members/"+user["id"],json={"accessRoleId":role["id"]})
        result=worker.get(base+REPORT,params={"through":NOV})
        assert result.status_code==200
        assert worker.post(base+REPORT+"/close",json=token(result.json())).status_code==403
        call("POST","/organizations/access/roles",json=dict(id=role["id"],name=role["name"],rights=["finance.view"],revision=1))
        assert worker.get(base+REPORT+"/export",params={"through":NOV}).status_code==403
