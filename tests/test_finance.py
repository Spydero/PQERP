"""Run only against an isolated PQERP_TEST_URL."""
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
import os
from uuid import uuid4

import pytest
import requests

from staff import create_operator
from test_receipt_audit import workspace

DOCS = "/finance/documents"
DAY = "2020-04-10"


def key():
    return str(uuid4())


def setup(call, **changes):
    profile = dict(registrations=[dict(registration="KA-TEST", state="29")],
                   irp="Not applicable", mode="Verification tax disabled", supplyTypes=["Domestic goods"],
                   series="MUG", cutover="2020-01-01", basis="Exclusive", rounding="Paise")
    call("PUT", "/finance/setup", json=profile | changes)


def prepare(call, kind, **data):
    return call("POST", DOCS, json=dict(kind=kind, requestId=key(), reference=key(), effective=DAY) | data)


def post(call, draft, **kwargs):
    return call("POST", DOCS+"/"+draft["id"]+"/post", json={"fingerprint":draft["fingerprint"]}, **kwargs)


def cash(call, kind, **data):
    return post(call, prepare(call, kind, **data))


def sales_order(call, loc, prices, basis="Exclusive"):
    customer = call("POST","/sales/customers",json=dict(name=key()))
    draft = call("POST","/sales/orders",json=dict(customerId=customer["id"],warehouseId=loc["warehouseId"],
        reference=key(),priceBasis=basis,lines=[dict(skuId=loc["skuId"],ordered=q,price=p) for q,p in prices]))
    return call("POST","/sales/orders/"+draft["id"]+"/confirm",json={"revision":1})


@pytest.fixture
def books(workspace):
    call, _, location = workspace
    loc = location | {"skuId":call("POST","/catalog/skus",json=dict(name="Mug",code=key()))["id"]}
    call("POST","/inventory/entries",json=loc | dict(kind="OPENING",quantity=10,unitCost="100",
        effective="2020-04-01",requestId=key(),reason="Opening count"))
    setup(call)
    return call,loc


def test_dispatch_collect_credit_and_refund(books):
    call,loc=books
    order=sales_order(call,loc,[(5,"175")])
    path="/sales/orders/"+order["id"]
    selections=[dict(lineId=order["lines"][0]["id"],quantity=3)]
    draft=prepare(call,"Invoice",orderId=order["id"],lines=selections)
    stock=lambda:call("GET","/inventory/stock",params=loc)
    before=stock()
    with ThreadPoolExecutor(2) as pool:
        first,retry=pool.map(lambda _:post(call,draft),range(2))
    assert first==retry and first["number"].startswith("TEST-") and first["amount"]=="525"
    assert before==stock()
    post(call,prepare(call,"Invoice",orderId=order["id"],lines=selections),expected=409)
    dispatch=DOCS+"/"+draft["id"]+"/dispatch"
    sent=call("POST",dispatch,json={})
    assert sent==call("POST",dispatch,json={})
    current=call("GET",path)
    assert current["lines"][0]["eligible"]==2 and current["lines"][0]["billed"]==3
    call("POST",path+"/cancel",json=dict(revision=current["revision"],reason="Customer cancelled",lines=[selections[0]|{"quantity":2}]))
    assert stock()["onHand"]==7
    receipt=prepare(call,"Customer receipt",account="Cash",effective="2020-04-11",allocations=[dict(sourceId=first["id"],amount="200")])
    with ThreadPoolExecutor(2) as pool:
        a,b=pool.map(lambda _:post(call,receipt),range(2))
    assert a==b
    def due():
        return next(d for d in call("GET",DOCS) if d["id"]==first["id"])["outstanding"]
    assert due()=="325.00"
    flow=call("GET","/finance/flow",params={"from":"2020-04-11","to":"2020-04-11"})
    assert flow["inflow"]=="200.00" and flow["rows"][0]["documentId"]==receipt["id"]
    credit=cash(call,"Credit",sourceId=first["id"],portionId=first["lines"][0]["id"],quantity=3,
                amount="525",category="Correction",reason="Customer rejected dispatch",effective="2020-04-12")
    assert due()=="-200.00" and call("GET","/finance/flow")["outflow"]=="0.00"
    refund=cash(call,"Refund",sourceId=credit["id"],amount="200",account="Cash",effective="2020-04-13")
    assert post(call,refund)==refund and due()=="0.00"
    move=next(m for m in stock()["movements"] if m["issueId"])
    reversal=loc | dict(kind="REVERSAL",movementId=move["id"],requestId=key(),effective="2020-04-14",reason="Dispatch cancelled")
    call("POST","/inventory/entries",json=reversal,expected=409)
    call("POST",DOCS+"/"+first["id"]+"/resolve",json={"reason":"Full credit confirmed"})
    call("POST","/inventory/entries",json=reversal)
    assert stock()["onHand"]==10


@pytest.mark.parametrize("basis,place,due,components",[
    ("Inclusive","29","118",{"CGST":"9.00","SGST":"9.00"}),
    ("Exclusive","27","139.24",{"IGST":"21.24"})])
def test_tax_history(books,basis,place,due,components):
    call,loc=books
    setup(call,mode="Verification GST")
    code=dict(code="MUG-18",registration="KA-TEST",classification=key(),effective="2020-01-01",rate="18",treatment="Taxable")
    call("POST","/finance/codes",json=code)
    call("PUT","/finance/classification/"+loc["skuId"],json=dict(classification=code["classification"]))
    o=sales_order(call,loc,[(1,"118")],basis)
    params=dict(orderId=o["id"],customerTreatment="Domestic",lines=[dict(lineId=o["lines"][0]["id"],quantity=1)])
    post(call,prepare(call,"Invoice",**params),expected=409)
    d=post(call,prepare(call,"Invoice",place=place,**params))
    assert d["amount"]==due and d["snapshot"]["componentTotals"]==components
    call("POST","/finance/codes",json=code|dict(effective="2020-04-11",rate="12"))
    assert post(call,d)==d


def test_transfer_permissions_and_failed_dispatch(books):
    call,loc=books
    opening=cash(call,"Opening",amount="300",account="Cash")
    transfer=cash(call,"Transfer",account="Cash",amount="200")
    assert sorted((e["account"],e["amount"]) for e in transfer["entries"])==[("Bank","200"),("Cash","-200")]
    # Workspace fixture is module-scoped. Filter the transfer itself by id.
    flow=call("GET","/finance/flow")
    assert sum(Decimal(e["amount"]) for e in flow["rows"] if e["documentId"]==transfer["id"])==0
    o=sales_order(call,loc,[(2,"175")])
    d=post(call,prepare(call,"Invoice",orderId=o["id"],lines=[dict(lineId=o["lines"][0]["id"],quantity=2)]))
    preview=call("GET","/inventory/entries/preview",params=loc|dict(effective=DAY))
    call("POST","/inventory/entries",json=loc|dict(kind="COUNT",quantity=10,version=preview["version"],effective=DAY,reason="Count closed",requestId=key()))
    call("POST",DOCS+"/"+d["id"]+"/dispatch",json={},expected=409)
    assert post(call,d)==d and call("GET","/inventory/stock",params=loc)["onHand"]==10
    retried=call("POST",DOCS+"/"+d["id"]+"/dispatch",json={"effective":"2020-04-11"})
    assert retried["number"]==d["number"] and call("GET","/inventory/stock",params=loc)["onHand"]==8
    org=next(m["organization"] for m in call("GET","/organizations") if any(w["id"]==loc["warehouseId"] for w in m["organization"]["warehouses"]))
    base=os.environ["PQERP_TEST_URL"]+"/api"
    with requests.Session() as worker:
        create_operator(call,worker,base)
        worker.headers["X-Organization"]=org["id"]
        assert worker.post(base+DOCS+"/"+opening["id"]+"/post",json={"fingerprint":opening["fingerprint"]}).status_code==403
        bad=dict(kind="Invoice",requestId=key(),effective=DAY,reference="Override",orderId=o["id"],lines=[dict(lineId=o["lines"][0]["id"],quantity=1,override="other",reason="Override")])
        assert worker.post(base+DOCS,json=bad).status_code==403
    other=call("POST","/organizations",json=dict(name="Other finance",warehouse="Main",currency="INR",timezone="Asia/Kolkata"))
    call("GET",DOCS+"/"+d["id"],headers={"X-Organization":other["id"]},expected=404)


def test_receipt_cost_handoff(workspace):
    call,_,loc=workspace
    sku=call("POST","/catalog/skus",json=dict(name="Cost evidence mug",code=key()))
    loc=loc|{"skuId":sku["id"]}
    supplier=call("POST","/purchasing/suppliers",json=dict(name=key()))
    po=call("POST","/purchasing/orders",json=dict(reference=key(),supplierId=supplier["id"],warehouseId=loc["warehouseId"],lines=[dict(skuId=sku["id"],ordered=10,price="100")]))
    path="/purchasing/orders/"+po["id"]
    call("POST",path+"/confirm",json={})
    delivery=call("POST",path+"/deliveries",json=dict(reference=key(),received="2020-04-05",requestId=key(),lines=[dict(lineId=po["lines"][0]["id"],quantity=10,cost="100")]))
    receipt=delivery["receipts"][0]["receiptId"]
    setup(call)
    o=sales_order(call,loc,[(4,"175")])
    d=post(call,prepare(call,"Invoice",orderId=o["id"],lines=[dict(lineId=o["lines"][0]["id"],quantity=4)]))
    call("POST",DOCS+"/"+d["id"]+"/dispatch",json={})
    def bill(q):
        return prepare(call,"Bill",supplierId=supplier["id"],supplierTotal=str(q*105),lines=[dict(receiptId=receipt,quantity=q,unitPrice="105")])
    first=post(call,bill(6)); second=post(call,bill(4))
    post(call,bill(1),expected=409)
    credit=cash(call,"Credit",sourceId=first["id"],portionId=first["lines"][0]["id"],amount="10",reason="Supplier price correction",category="Price allowance")
    def evidence():
        assert post(call,first)==first and post(call,second)==second
        assert [d["snapshot"]["variance"] for d in [first,second]]==["30.00","20.00"]
        assert sum(Decimal(d["snapshot"]["originalCost"]) for d in [first,second])==1000
        assert sum(Decimal(d["snapshot"]["knownCost"]) for d in [first,second])-Decimal(credit["amount"])==1040
        assert call("GET","/inventory/stock",params=loc)["onHand"]==6
    evidence()
    payment=prepare(call,"Supplier payment",account="Bank",allocations=[dict(sourceId=first["id"],amount="620"),dict(sourceId=second["id"],amount="420")])
    base=os.environ["PQERP_TEST_URL"]+"/api"
    org=next(m["organization"] for m in call("GET","/organizations") if any(w["id"]==loc["warehouseId"] for w in m["organization"]["warehouses"]))
    with requests.Session() as reviewer:
        worker=create_operator(call,reviewer,base)
        reviewer.headers["X-Organization"]=org["id"]
        call("PATCH","/organizations/members/"+worker["id"],json={"role":"Admin"})
        post(call,payment,expected=409)
        reviewer.post(base+DOCS+"/"+payment["id"]+"/review",json={"fingerprint":payment["fingerprint"],"decision":"Approved"}).raise_for_status()
        post(call,payment)
    evidence()


def test_stale_review_mixed_rates_and_paise(books):
    call,loc=books
    setup(call,mode="Verification GST")
    classification=key()
    code=dict(code="Domestic",classification=classification,registration="KA-TEST",effective="2020-01-01",rate="18",treatment="Taxable")
    call("POST","/finance/codes",json=code)
    call("PUT","/finance/classification/"+loc["skuId"],json=dict(classification=classification))
    o=sales_order(call,loc,[(1,"0.0555"),(1,"118")])
    lines=[dict(lineId=l["id"],quantity=1) for l in o["lines"]]
    data=dict(orderId=o["id"],lines=lines,place="29",customerTreatment="Domestic")
    d=prepare(call,"Invoice",**data)
    call("POST","/finance/codes",json=code|dict(code="Reduced",effective="2020-04-02",rate="5"))
    post(call,d,expected=409)
    params=d["input"]|dict(lines=[lines[0]|dict(override="Domestic",reason="Confirmed classification"),lines[1]])
    current=call("PUT",DOCS+"/"+d["id"],json=params)
    post(call,d,expected=409)
    posted=post(call,current)
    s=posted["snapshot"]
    assert [l["tax"] for l in s["lines"]]==["0.02","5.90"]
    assert s["amountDue"]=="123.98" and posted["registrationPayload"]["ValDtls"]["TotInvVal"]==123.98
    assert sum(Decimal(l["amount"]) for l in s["lines"])==Decimal(posted["amount"])


@pytest.mark.parametrize("price,expected,adjustment",[("525.49","525","-0.49"),("525.50","526","0.50")])
def test_whole_rupee_and_credit(books,price,expected,adjustment):
    call,loc=books
    setup(call,rounding="Whole rupee")
    o=sales_order(call,loc,[(1,price)])
    d=post(call,prepare(call,"Invoice",orderId=o["id"],lines=[dict(lineId=o["lines"][0]["id"],quantity=1)]))
    assert d["amount"]==expected and d["snapshot"]["roundOff"]==adjustment and post(call,d)==d
    credit=cash(call,"Credit",sourceId=d["id"],portionId=d["lines"][0]["id"],quantity=1,amount=expected,category="Correction",reason="Sale cancelled")
    assert credit["amount"]==expected
    call("POST",DOCS+"/"+d["id"]+"/resolve",json={"reason":"Shipment cancelled"})
    assert call("GET","/sales/orders/"+o["id"])["lines"][0]["eligible"]==1


def test_consolidated_matching_rollback_and_freight(workspace):
    call,_,loc=workspace
    supplier=call("POST","/purchasing/suppliers",json={"name":key()})
    po=call("POST","/purchasing/orders",json=dict(reference=key(),supplierId=supplier["id"],warehouseId=loc["warehouseId"],lines=[dict(skuId=loc["skuId"],ordered=10,price="100")]))
    path="/purchasing/orders/"+po["id"]
    call("POST",path+"/confirm",json={})
    def receive(q):
        result=call("POST",path+"/deliveries",json=dict(reference=key(),received="2020-04-05",requestId=key(),lines=[dict(lineId=po["lines"][0]["id"],quantity=q,cost="100")]))
        return result["receipts"][0]["receiptId"]
    a,b=receive(6),receive(4)
    params=dict(supplierId=supplier["id"],supplierTotal="1080",sharedFreight="40",allocationBasis="By quantity")
    lines=[dict(receiptId=a,quantity=6,unitPrice="105",freight="24",discount="10"),
           dict(receiptId=b,quantity=4,unitPrice="105",freight="16")]
    bad=prepare(call,"Bill",**params,lines=[lines[0],lines[1]|dict(quantity=5)])
    post(call,bad,expected=409)
    assert call("GET",DOCS+"/"+bad["id"])["lines"]==[]
    bill=post(call,prepare(call,"Bill",**params,lines=lines))
    assert bill["snapshot"]["knownCost"]=="1080.00" and bill["snapshot"]["freightResidual"]=="0.00"
    assert all(l["evidence"]["receiptTaxTreatment"]=="Unknown" for l in bill["lines"])
    rows=[r for r in call("GET","/finance/receipt-evidence") if r["receiptId"] in [a,b]]
    assert sum(Decimal(r["difference"]) for r in rows)==80
    assert all(r["eligible"]==0 and r["documents"][0]["id"]==bill["id"] for r in rows)


def test_historical_invoice_preserves_issuer_without_new_stock_or_cash(workspace):
    call,_,_ = workspace
    historical=call("POST","/organizations",json=dict(name="Historical archive",warehouse="Archive",currency="INR",timezone="Asia/Kolkata"))
    def tenant(method,path,**kw):
        return call(method,path,headers={"X-Organization":historical["id"]},**kw)
    wh=next(m["organization"] for m in call("GET","/organizations") if m["organization"]["id"]==historical["id"])["warehouses"][0]["id"]
    sku=tenant("POST","/catalog/skus",json=dict(name="Archived mug",code="OLD"))
    loc=dict(warehouseId=wh,skuId=sku["id"])
    tenant("POST","/inventory/entries",json=loc|dict(kind="OPENING",quantity=2,unitCost="100",effective=DAY,reason="Archive opening",requestId=key()))
    o=sales_order(tenant,loc,[(1,"175")])
    shipment=tenant("POST","/sales/orders/"+o["id"]+"/shipments",json=dict(requestId=key(),effective=DAY,reference="OLD-SHIP",lines=[dict(lineId=o["lines"][0]["id"],quantity=1)]))
    setup(tenant)
    before=tenant("GET","/inventory/stock",params=loc)
    d=cash(tenant,"External invoice",reference="EXT-2019/088",issuer="Previous billing system",orderId=o["id"],shipmentId=shipment["id"],amount="175")
    assert d["number"] is None and d["snapshot"]["externalNumber"]=="EXT-2019/088"
    assert tenant("GET",DOCS)[0]["outstanding"] is None
    assert before==tenant("GET","/inventory/stock",params=loc)
    assert tenant("GET","/finance/flow")["closing"]=="0.00"


def test_registered_address_and_unconfirmed_live_gate(books):
    call,_=books
    regs=[dict(registration="29AAFCD5862R000",state="29",address=dict(legalName="Test seller",address="10 Station Road",city="Bengaluru",pin="560001"))]
    setup(call,registrations=regs,mode="Verification GST",irp="Required")
    settings=call("GET","/finance/setup")["profile"]["jurisdiction"]
    assert settings["registrations"][0]["address"]["city"]=="Bengaluru"
    call("PUT","/finance/setup",json=settings|{"mode":"Live GST"},expected=409)
    assert call("GET","/finance/setup")["profile"]["mode"]=="Verification GST"


def test_linked_return_credit_without_cash_and_duplicate_payment_reference(books):
    call,loc=books
    o=sales_order(call,loc,[(5,"175")])
    inv=post(call,prepare(call,"Invoice",orderId=o["id"],lines=[dict(lineId=o["lines"][0]["id"],quantity=3)]))
    call("POST",DOCS+"/"+inv["id"]+"/dispatch",json={})
    move=next(m for m in call("GET","/inventory/stock",params=loc)["movements"] if m["issueId"])
    r=call("POST","/returns/sources/"+move["id"],json=dict(requestId=key(),quantity=1,reason="Inspect returned mug"))
    call("POST","/returns/"+r["id"]+"/post",json=dict(requestId=key(),quantity=1,action="HOLD",effective=DAY,reason="Inspect rim"))
    available=call("GET",DOCS+"/"+inv["id"]+"/returns")
    assert [v["id"] for v in available]==[r["id"]]
    credit=cash(call,"Credit",sourceId=inv["id"],portionId=inv["lines"][0]["id"],quantity=1,amount="175",category="Goods return",returnId=r["id"],reason="Accepted return")
    assert credit["entries"]==[] and call("GET","/inventory/stock",params=loc)["held"]==1
    ref=key()
    payments=[prepare(call,"Customer receipt",account="Bank",reference=ref,allocations=[dict(sourceId=inv["id"],amount="10")]) for _ in range(2)]
    post(call,payments[0])
    post(call,payments[1],expected=409)
    assert call("GET",DOCS+"/"+payments[1]["id"])["entries"]==[]


def test_admin_expense_and_operator_draft_with_refund_authority(books):
    call,loc=books
    org=next(m["organization"] for m in call("GET","/organizations") if any(w["id"]==loc["warehouseId"] for w in m["organization"]["warehouses"]))
    base=os.environ["PQERP_TEST_URL"]+"/api"
    with requests.Session() as operator:
        worker=create_operator(call,operator,base)
        operator.headers["X-Organization"]=org["id"]
        draft=operator.post(base+DOCS,json=dict(kind="Expense",effective="2020-04-15",requestId=key(),reference=key(),account="Bank",amount="15.05")).json()
        path=base+DOCS+"/"+draft["id"]+"/post"
        assert operator.post(path,json={"fingerprint":draft["fingerprint"]}).status_code==403
        call("PATCH","/organizations/members/"+worker["id"],json={"role":"Admin"})
        result=operator.post(path,json={"fingerprint":draft["fingerprint"]})
        assert result.status_code==200 and result.json()["entries"][0]["amount"]=="-15.05"
        order=sales_order(call,loc,[(1,"10")])
        invoice=post(call,prepare(call,"Invoice",orderId=order["id"],lines=[dict(lineId=order["lines"][0]["id"],quantity=1)]))
        cash(call,"Customer receipt",account="Bank",allocations=[dict(sourceId=invoice["id"],amount="10")])
        credit=cash(call,"Credit",sourceId=invoice["id"],portionId=invoice["lines"][0]["id"],amount="10",reason="Price correction",category="Price allowance")
        refund=prepare(call,"Refund",sourceId=credit["id"],account="Bank",amount="10")
        endpoint=base+DOCS+"/"+refund["id"]+"/post"
        assert operator.post(endpoint,json={"fingerprint":refund["fingerprint"]}).status_code==409
        operator.post(base+DOCS+"/"+refund["id"]+"/review",json={"fingerprint":refund["fingerprint"],"decision":"Approved"}).raise_for_status()
        assert operator.post(endpoint,json={"fingerprint":refund["fingerprint"]}).json()["entries"][0]["amount"]=="-10"
        call("PATCH","/organizations/members/"+worker["id"],json={"role":"Operator"})
        assert operator.post(endpoint,json={"fingerprint":refund["fingerprint"]}).status_code==403


def test_union_territory_zero_and_exempt_treatments(books):
    call,loc=books
    setup(call,mode="Verification GST",registrations=[dict(registration="UT-TEST",state="35",unionTerritory=True)])
    cls=key()
    base=dict(classification=cls,registration="UT-TEST",effective="2020-01-01")
    call("PUT","/finance/classification/"+loc["skuId"],json={"classification":cls})
    for code,rate in [("Taxable","18"),("Exempt","0"),("Zero-rated","0")]:
        call("POST","/finance/codes",json=base|dict(code=code,rate=rate,treatment=code))
    o=sales_order(call,loc,[(1,"118")]*3,"Inclusive")
    lines=[dict(lineId=l["id"],quantity=1,override=c,reason="Reviewed domestic treatment") for l,c in zip(o["lines"],["Taxable","Exempt","Zero-rated"])]
    d=post(call,prepare(call,"Invoice",orderId=o["id"],lines=lines,place="35",customerTreatment="Domestic"))
    assert d["snapshot"]["componentTotals"]=={"CGST":"9.00","UTGST":"9.00"}
    assert [l["treatment"] for l in d["snapshot"]["lines"]]==["Taxable","Exempt","Zero-rated"]


def test_competing_distinct_dispatch_drafts(books):
    call,loc=books
    order=sales_order(call,loc,[(5,"175")])
    lines=[dict(lineId=order["lines"][0]["id"],quantity=3)]
    drafts=[prepare(call,"Invoice",orderId=order["id"],lines=lines) for _ in range(2)]
    def attempt(d):
        try:
            return post(call,d)["id"]
        except requests.HTTPError as error:
            assert error.response.status_code==409
            return None
    with ThreadPoolExecutor(2) as pool:
        results=list(pool.map(attempt,drafts))
    assert results.count(None)==1
    documents=[call("GET",DOCS+"/"+d["id"]) for d in drafts]
    assert sum(bool(d["number"]) for d in documents)==1
    assert sum(len(d["lines"]) for d in documents)==1
    assert sum(Decimal(d["outstanding"] or 0) for d in documents)==525
    assert call("GET","/inventory/stock",params=loc)["onHand"]==10
