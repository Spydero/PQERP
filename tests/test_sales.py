from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4
import os
import pytest
import requests

from staff import create_operator
from test_receipt_audit import workspace


@pytest.fixture
def sales(workspace):
    call, _, loc = workspace
    loc = loc | {"skuId": call("POST", "/catalog/skus", json={"name":"Blue mug","code":uuid4().hex})["id"]}
    call("POST", "/inventory/entries", json=loc | dict(kind="OPENING",quantity=7,unitCost="125",
         effective="2020-04-01",reason="Approved opening",requestId=str(uuid4())))
    customer = call("POST", "/sales/customers", json=dict(name=uuid4().hex))
    def create(*quantities):
        lines = [dict(skuId=loc["skuId"],ordered=q,price="175") for q in quantities]
        return "/sales/orders/" + call("POST", "/sales/orders", json=dict(customerId=customer["id"],
            warehouseId=loc["warehouseId"],reference=uuid4().hex,lines=lines))["id"]
    def balance():
        result = call("GET", "/inventory/stock", params=loc)
        return [result[k] for k in ("onHand","reserved","available")]
    return call, loc, create, balance


def test_ship_cancel_reverse(sales):
    call, loc, create, balance = sales
    path = create(5)
    assert balance() == [7,0,7]
    order = call("POST", path+"/confirm", json={"revision":1})
    assert balance() == [7,5,2]
    other = call("POST","/organizations/warehouses",json=dict(name=uuid4().hex))["id"]
    transfer = call("POST","/inventory/transfers",json=dict(sourceId=loc["warehouseId"],destinationId=other,
         skuId=loc["skuId"],quantity=3,transferred="2020-04-02"))
    call("POST","/inventory/transfers/"+transfer["id"]+"/post",expected=409,json={"revision":1})
    line = order["lines"][0]["id"]
    payload = dict(requestId=str(uuid4()),effective="2020-04-02",lines=[dict(lineId=line,quantity=3)])
    ship = call("POST",path+"/shipments",json=payload)
    assert call("POST",path+"/shipments",json=payload) == ship
    assert balance() == [4,2,2]
    current = call("GET",path)
    cancel = dict(reason="Customer reduced order",revision=current["revision"],lines=[dict(lineId=line,quantity=2)])
    assert call("POST",path+"/cancel",json=cancel)["status"] == "Closed"
    assert balance() == [4,0,4]
    issue = call("GET","/inventory/issues/"+ship["items"][0]["issueId"])
    assert issue["shipment"]["orderId"] == order["id"]
    call("POST","/inventory/entries",json=loc | dict(kind="REVERSAL",movementId=issue["movement"]["id"],
        effective="2020-04-03",requestId=str(uuid4()),reason="Dispatch recorded in error"))
    reopened = call("GET",path)["lines"][0]
    assert [reopened[k] for k in ["outstanding","cancelled","reserved"]] == [3,2,3]
    assert balance() == [7,3,4]


def test_allocation_race_shortage_and_permissions(sales):
    call,loc,create,balance = sales
    paths = [create(7),create(7)]
    with ThreadPoolExecutor(2) as pool:
        orders = list(pool.map(lambda p:call("POST",p+"/confirm",json={"revision":1}),paths))
    assert sorted(o["lines"][0]["reserved"] for o in orders) == [0,7]
    assert balance() == [7,7,0]
    selection = loc | dict(effective="2020-04-03")
    version = call("GET","/inventory/entries/preview",params=selection)["version"]
    call("POST","/inventory/entries",json=selection | dict(kind="COUNT",version=version,quantity=6,
         requestId=str(uuid4()),reason="Shelf count"))
    assert balance() == [6,7,-1]
    org = call("GET","/organizations")[0]["organization"]
    base = os.environ["PQERP_TEST_URL"] + "/api"
    with requests.Session() as operator:
        create_operator(call,operator,base)
        operator.headers["X-Organization"] = org["id"]
        assert operator.post(base+paths[0]+"/allocate",json={"revision":2}).status_code == 403


def test_multiline_rollback_then_partial_backorder(sales):
    call, loc, create, balance = sales
    path = create(3,7)
    order = call("POST",path+"/confirm",json={"revision":1})
    first, second = order["lines"]
    assert [first["reserved"],second["reserved"],second["awaiting"]] == [3,4,3]
    payload = dict(requestId=str(uuid4()),effective="2020-04-02",
        lines=[dict(lineId=first["id"],quantity=3),dict(lineId=second["id"],quantity=5)])
    call("POST",path+"/shipments",json=payload,expected=409)
    assert call("GET",path) == order and balance() == [7,7,0]
    receipt = call("POST","/inventory/receipts",json=loc | dict(quantity=3,cost="125",received="2020-04-03"))
    call("POST","/inventory/receipts/"+receipt["id"]+"/post",json={"revision":1})
    assert balance() == [10,7,3]
    assert call("POST",path+"/allocate",json={"revision":2})["lines"][1]["reserved"] == 7
    payload["effective"] = "2020-04-03"
    assert len(call("POST",path+"/shipments",json=payload)["items"]) == 2
    assert balance() == [2,2,0]


def test_shipment_races_cancellation(sales):
    call, _, create, balance = sales
    path = create(1)
    order = call("POST",path+"/confirm",json={"revision":1})
    lines = [dict(lineId=order["lines"][0]["id"],quantity=1)]
    operations = [
        ("/shipments", dict(lines=lines,effective="2020-04-02",requestId=str(uuid4()))),
        ("/cancel", dict(lines=lines,reason="Customer withdrew",revision=order["revision"])),
    ]
    def attempt(op):
        try:
            call("POST",path+op[0],json=op[1])
            return 200
        except requests.HTTPError as e:
            return e.response.status_code
    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(attempt,operations)) == [200,409]
    result = call("GET",path)
    line = result["lines"][0]
    assert result["status"] == "Closed" and line["cancelled"]+line["shipped"] == 1
    remaining = 7-line["shipped"]
    assert balance() == [remaining,0,remaining]


def test_operator_shipment_and_tenant_isolation(sales):
    call, loc, create, balance = sales
    path = create(2)
    order = call("POST",path+"/confirm",json={"revision":1})
    org = call("GET","/organizations")[0]["organization"]
    base = os.environ["PQERP_TEST_URL"]+"/api"
    payload = dict(requestId=str(uuid4()),effective="2020-04-02",lines=[dict(lineId=order["lines"][0]["id"],quantity=1)])
    with requests.Session() as operator:
        worker = create_operator(call,operator,base)
        operator.headers["X-Organization"] = org["id"]
        for action in ["/confirm","/allocate","/cancel"]:
            assert operator.post(base+path+action,json={}).status_code == 403
        sent = operator.post(base+path+"/shipments",json=payload)
        assert sent.status_code == 200 and balance() == [6,1,5]
        call("DELETE","/organizations/members/"+worker["id"],json={})
        assert operator.post(base+path+"/shipments",json=payload).status_code == 401
    other = call("POST","/organizations",json=dict(name="Other",warehouse="Other",timezone="Asia/Kolkata",currency="INR"))
    call("GET",path,headers={"X-Organization":other["id"]},expected=404)
    call("POST",path+"/shipments",json=payload,headers={"X-Organization":other["id"]},expected=404)
    call("POST","/inventory/issues",expected=422,json=loc | dict(issued="2020-04-02",quantity=1,reason="CUSTOMER_SHIPMENT"))
