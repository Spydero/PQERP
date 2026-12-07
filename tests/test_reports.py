"""M6 fixture arithmetic, source links and parity across each report entry point."""
import os
from uuid import uuid4
import requests
from staff import create_operator
from test_receipt_audit import workspace
from test_sales import sales
from test_finance import books, cash, sales_order
from test_returns import authorization, posting

def read(call, path, **params):
    report = call("GET", path, params=params)
    for suffix in ["/summary", "/export"]:
        assert call("GET", path+suffix, params=params) == report
    return report

def receive(call,loc,n):
    receipt=call("POST","/inventory/receipts",json=loc|dict(quantity=n,cost="100",received="2020-04-02"))
    call("POST","/inventory/receipts/"+receipt["id"]+"/post",json={"revision":1})

def confirm(call,path):
    return call("POST",path+"/confirm",json={"revision":1})

def ship(call,path,lines,date="2020-04-03"):
    payload=dict(requestId=str(uuid4()),effective=date,lines=[dict(lineId=l["id"],quantity=q) for l,q in lines])
    result=call("POST",path+"/shipments",json=payload)
    assert call("POST",path+"/shipments",json=payload)==result
    return result

def test_location_floor_hold_and_purchase_context(sales):
    call,loc,create,_=sales
    receive(call,loc,3) # opening 7 + 3 - shipment 2 + hold receipt 2 = 10
    path=create(2)
    sent=ship(call,path,[(confirm(call,path)["lines"][0],2)])
    issue=call("GET","/inventory/issues/"+sent["items"][0]["issueId"])
    auth=call("POST","/returns/sources/"+issue["movement"]["id"],json=authorization(2))
    call("POST","/returns/"+auth["id"]+"/post",json=posting("HOLD",2))
    confirm(call,create(6))
    other=call("POST","/organizations/warehouses",json={"name":"Surplus"})["id"]
    receive(call,loc|dict(warehouseId=other),20)
    supplier=call("POST","/purchasing/suppliers",json={"name":"M6 supplier"})
    po=call("POST","/purchasing/orders",json=dict(reference=str(uuid4()),supplierId=supplier["id"],warehouseId=loc["warehouseId"],lines=[dict(skuId=loc["skuId"],ordered=4,price="3")]))
    call("POST","/purchasing/orders/"+po["id"]+"/confirm",json={})
    path="/inventory/reports/below-minimum"
    for minimum,count in [(None,0),(2,0),(3,1),(3,1),(None,0)]:
        call("PUT","/inventory/reports/minimum",json=loc|dict(minimum=minimum))
        assert read(call,path,skuId=loc["skuId"])["totals"]["count"]==count
        if count:
            row=read(call,path,**loc)["rows"][0]
            assert [row["cells"][k] for k in ["onHand","held","reserved","available","minimum","shortfall","incoming"]]==[10,2,6,2,3,1,4]
            assert row["sources"][1]["id"]==po["id"]
    assert len(call("GET","/inventory/reports/minimum/history",params=loc))==3
    call("PUT","/inventory/reports/minimum",json=loc|dict(minimum=3))
    base=os.environ["PQERP_TEST_URL"]+"/api"
    with requests.Session() as staff:
        user=create_operator(call,staff,base)
        org=next(m["organization"] for m in call("GET","/organizations") if any(w["id"]==loc["warehouseId"] for w in m["organization"]["warehouses"]))
        staff.headers["X-Organization"]=org["id"]
        role=call("POST","/organizations/access/roles",json={"name":"Warehouse only","rights":["inventory.view"],"revision":0})
        call("PUT","/organizations/access/members/"+user["id"],json={"accessRoleId":role["id"]})
        for suffix in ["","/summary","/export"]:
            row=staff.get(base+path+suffix,params=loc).json()["rows"][0]
            assert "incoming" not in row["cells"] and len(row["sources"])==1
            for restricted in ["/inventory/reports/commerce-stock", "/sales/reports/commerce-demand", "/finance/reports/commerce-amounts"]:
                assert staff.get(base+restricted+suffix).status_code==403
        assert staff.put(base+"/inventory/reports/minimum",json=loc|dict(minimum=10)).status_code==403
    call("DELETE","/organizations/members/"+user["id"],json={})
    assert read(call,"/purchasing/reports/incoming",reference=po["reference"])["rows"][0]["cells"]["outstanding"]==4
    history=read(call,"/inventory/reports/movements",**loc,**{"from":"2020-04-03","to":"2020-04-08"})
    assert [history["balances"][0]["cells"][k] for k in ["opening","in","out","closing"]]==[10,2,2,10]
    assert history["points"][-1]["value"]==10
    empty=call("POST","/organizations",json=dict(name="Empty",warehouse="Main",currency="INR",timezone="Asia/Kolkata"))
    assert call("GET",path,headers={"X-Organization":empty["id"]})["rows"]==[]

def test_whole_order_first_dispatch_and_corrections(sales):
    call,loc,create,_=sales
    receive(call,loc,20)
    p=create(3,2)
    order=confirm(call,p)
    lines=order["lines"]
    call("POST",p+"/cancel",json=dict(revision=order["revision"],reason="Reduce before shipping",lines=[dict(lineId=lines[0]["id"],quantity=1)]))
    first=ship(call,p,[(lines[0],2),(lines[1],2)])
    split=create(10,1)
    a,b=confirm(call,split)["lines"]
    ship(call,split,[(a,6),(b,1)])
    later=ship(call,split,[(a,4)],"2020-04-02")
    confirm(call,create(50))
    cancelled=create(1)
    never=confirm(call,cancelled)
    call("POST",cancelled+"/cancel",json=dict(revision=never["revision"],reason="Withdrawn",lines=[dict(lineId=never["lines"][0]["id"],quantity=1)]))
    params=dict(warehouseId=loc["warehouseId"],party=order["customer"]["name"],**{"from":"2020-04-03","to":"2020-04-03"})
    def result():
        r=read(call,"/sales/reports/first-dispatch",**params)
        assert r["totals"]==dict(complete=1,eligible=2,excluded=0,percentage=50)
        return r
    before=result()
    assert [l["outstanding"] for l in next(r for r in before["rows"] if r["cells"]["result"]=="Complete")["evidence"]]==[2,2]
    assert len(read(call,"/sales/reports/first-dispatch",cohort="Complete",**params)["rows"])==1
    issue=call("GET","/inventory/issues/"+later["items"][0]["issueId"])
    call("POST","/inventory/entries",json=loc|dict(kind="REVERSAL",movementId=issue["movement"]["id"],requestId=str(uuid4()),effective="2020-04-07",reason="Correction"))
    reopened=call("GET",split)
    assert reopened["lines"][0]["outstanding"]==4
    call("POST",split+"/cancel",json=dict(revision=reopened["revision"],reason="Customer requested split then cancelled",lines=[dict(lineId=a["id"],quantity=1)]))
    issue=call("GET","/inventory/issues/"+first["items"][0]["issueId"])
    record=call("POST","/returns/sources/"+issue["movement"]["id"],json=authorization(1))
    call("POST","/returns/"+record["id"]+"/post",json=posting("HOLD",1))
    assert result()["totals"]==before["totals"]
    rows=read(call,"/sales/reports/fulfilment",reference=reopened["reference"])["rows"]
    assert len(rows)==2
    quantities={c["line"]:(c["outstanding"],c["shipped"],c["cancelled"])
                for c in (row["cells"] for row in rows)}
    assert quantities=={a["position"]:(3,6,1), b["position"]:(0,1,0)}
    assert read(call,"/sales/reports/needs-stock",party=order["customer"]["name"])["rows"]

def test_cash_dispatch_payment_transfer_and_match(books):
    call,loc=books
    order=sales_order(call,loc,[(3,"175")])
    invoice=cash(call,"Invoice",orderId=order["id"],lines=[dict(lineId=order["lines"][0]["id"],quantity=3)])
    call("POST","/finance/documents/"+invoice["id"]+"/dispatch",json={})
    cash(call,"Customer receipt",effective="2020-04-11",account="Cash",allocations=[dict(sourceId=invoice["id"],amount="200")])
    for cutoff,expected in [("2020-04-10","525.00"),("2020-04-11","325.00")]:
        assert read(call,"/finance/reports/outstanding",to=cutoff,reference=invoice["id"])["totals"]["receivables"]==expected
    transfer=cash(call,"Transfer",account="Cash",amount="200",effective="2020-04-12")
    flow="/finance/reports/cash"
    before=read(call,flow)
    assert before["totals"]==dict(inflow="200.00",outflow="0.00",Cash="0.00",Bank="200.00")
    queue="/finance/reports/reconciliation"
    assert read(call,queue,reference=transfer["id"])["totals"]["count"]==1
    call("POST","/finance/documents/"+transfer["id"]+"/reconcile",json=dict(statementRef="M6 bank",cashRef="M6 slip",amount="200",revision=0))
    assert read(call,flow)==before
    assert read(call,queue,reference=transfer["id"])["rows"]==[]
    assert read(call,queue,reference=transfer["id"],status="Matched")["totals"]["count"]==1

def test_scoped_reports_after_revocation(workspace):
    call,_,loc=workspace
    org=next(m["organization"] for m in call("GET","/organizations") if any(w["id"]==loc["warehouseId"] for w in m["organization"]["warehouses"]))
    other=call("POST","/organizations",json=dict(name="Other",warehouse="Main",currency="INR",timezone="Asia/Kolkata"))
    base=os.environ["PQERP_TEST_URL"]+"/api"
    with requests.Session() as staff:
        member=create_operator(call,staff,base)
        role=call("POST","/organizations/access/roles",json={"name":"Stock reader","rights":["inventory.view"],"revision":0})
        call("PUT","/organizations/access/members/"+member["id"],json={"accessRoleId":role["id"]})
        for suffix in ["","/summary","/export"]:
            for module,status in [("inventory/reports/below-minimum",200),("purchasing/reports/incoming",403),("sales/reports/first-dispatch",403),("finance/reports/cash",403),("finance/reports/margin",403)]:
                for tenant,expected in [(org["id"],status),(other["id"],403)]:
                    assert staff.get(base+"/"+module+suffix,headers={"X-Organization":tenant}).status_code==expected
        call("POST","/organizations/access/roles",json={"id":role["id"],"revision":1,"name":"Sales reader","rights":["sales.view"]})
        for suffix in ["","/summary","/export"]:
            assert staff.get(base+"/inventory/reports/position"+suffix,headers={"X-Organization":org["id"]}).status_code==403

def test_inactive_location_history_and_transfer_direction(workspace):
    call,_,loc=workspace
    depot=call("POST","/organizations/warehouses",json={"name":"Archive depot"})["id"]
    sku=call("POST","/catalog/skus",json={"name":"Archive cup","code":uuid4().hex})["id"]
    receive(call,dict(skuId=sku,warehouseId=depot),3)
    transfer=call("POST","/inventory/transfers",json=dict(skuId=sku,sourceId=depot,destinationId=loc["warehouseId"],quantity=3,transferred="2020-04-03"))
    call("POST","/inventory/transfers/"+transfer["id"]+"/post",json={"revision":1})
    call("PUT","/organizations/warehouses/"+depot+"/status",json={"active":False})
    report=read(call,"/inventory/reports/movements",skuId=sku,**{"from":"2020-04-03"})
    assert sorted((r["cells"]["opening"],r["cells"]["in"],r["cells"]["out"],r["cells"]["closing"]) for r in report["balances"])==[(0,3,0,3),(3,0,3,0)]
    assert report["points"]==[dict(date="2020-04-03",value=3)]
    assert read(call,"/inventory/reports/movements",skuId=sku,warehouseId=depot,type="Transfer")["rows"][0]["cells"]["quantity"]==-3
