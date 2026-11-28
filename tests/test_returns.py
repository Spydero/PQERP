import os
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import requests

from staff import create_operator

from test_purchasing import purchase
from test_receipt_audit import workspace
from test_sales import sales


def authorization(units):
    return dict(requestId=str(uuid4()), quantity=units, reason="Customer request")


def posting(action, units):
    return dict(action=action, quantity=units, requestId=str(uuid4()),
                effective="2020-04-08", reason="Inspection recorded")


def test_return_hold_inspection_and_allocation(sales):
    call, loc, create, balance = sales
    path = create(3)
    order = call("POST", path+"/confirm", json={"revision": 1})
    ship = call("POST", path+"/shipments", json=dict(requestId=str(uuid4()), effective="2020-04-02",
                lines=[dict(lineId=order["lines"][0]["id"], quantity=3)]))
    issue = call("GET", "/inventory/issues/"+ship["items"][0]["issueId"])
    source = "/returns/sources/"+issue["movement"]["id"]
    auth = authorization(2)
    record = call("POST", source, json=auth)
    assert call("POST", source, json=auth)["id"] == record["id"]
    call("POST", source, json=authorization(2), expected=409)
    assert balance() == [4, 0, 4]
    route = "/returns/"+record["id"]+"/post"
    payload = posting("HOLD", 2)
    with requests.Session() as worker:
        base = os.environ["PQERP_TEST_URL"]+"/api"
        create_operator(call, worker, base)
        worker.headers["X-Organization"] = call("GET", "/organizations")[0]["organization"]["id"]
        assert worker.post(base+source, json=authorization(1)).status_code == 403
        received = worker.post(base+route, json=payload)
        received.raise_for_status()
        entry = received.json()
        assert worker.post(base+route, json=posting("DISPOSE", 1)).status_code == 403
    assert call("POST", route, json=payload) == entry
    call("POST", route, json=payload | {"quantity": 1}, expected=409)
    assert balance() == [6, 0, 4]
    other = create(6)
    assert call("POST", other+"/confirm", json={"revision": 1})["lines"][0]["reserved"] == 4
    call("POST", route, json=posting("RELEASE", 3), expected=409)
    call("POST", route, json=posting("RELEASE", 1))
    assert balance() == [6, 4, 1]
    call("POST", route, json=posting("DISPOSE", 1))
    assert balance() == [5, 4, 1]
    record = call("POST", source, json=authorization(1))
    call("POST", "/returns/"+record["id"]+"/post", json=posting("SALEABLE", 1))
    assert balance() == [6, 4, 2]
    assert call("GET", path)["status"] == "Closed"
    assert call("GET", source)["eligible"] == 0
    call("POST", "/inventory/entries", json=loc | dict(kind="REVERSAL", movementId=issue["movement"]["id"],
         effective="2020-04-09", requestId=str(uuid4()), reason="Correction"), expected=409)


def test_supplier_authorization_cancellation_and_dispatch(purchase):
    call, _, path, data, payload = purchase
    call("POST", path+"/confirm", json={})
    delivery = call("POST", path+"/deliveries", json=payload)
    receipt = call("GET", "/inventory/receipts/"+delivery["receipts"][0]["receiptId"])
    source = "/returns/sources/"+receipt["movement"]["id"]
    units = receipt["quantity"]
    record = call("POST", source, json=authorization(units))
    call("POST", "/returns/"+record["id"]+"/cancel", json={"reason": "Wrong packing slip"})
    assert call("GET", source)["eligible"] == units
    record = call("POST", source, json=authorization(2))
    route = "/returns/"+record["id"]+"/post"
    call("POST", route, json=posting("HOLD", 2), expected=422)
    sent = posting("DISPATCH", 2)
    assert call("POST", route, json=sent) == call("POST", route, json=sent)
    stock = call("GET", "/inventory/stock", params=dict(skuId=receipt["skuId"], warehouseId=data["warehouseId"]))
    assert stock["onHand"] == units - 2 and stock["held"] == 0
    assert [l["outstanding"] for l in call("GET", path)["lines"]] == [4, 0]


def test_concurrent_return_authorizations_and_count_cutoff(purchase):
    call, _, path, data, payload = purchase
    call("POST", path+"/confirm", json={})
    delivery = call("POST", path+"/deliveries", json=payload)
    receipt = call("GET", "/inventory/receipts/"+delivery["receipts"][0]["receiptId"])
    source = "/returns/sources/"+receipt["movement"]["id"]

    def attempt(_):
        try:
            return call("POST", source, json=authorization(receipt["quantity"]))["id"]
        except requests.HTTPError as error:
            assert error.response.status_code == 409

    with ThreadPoolExecutor(2) as pool:
        ids = [r for r in pool.map(attempt, range(2)) if r]
    assert len(ids) == 1
    loc = dict(skuId=receipt["skuId"], warehouseId=data["warehouseId"], effective="2020-04-08")
    preview = call("GET", "/inventory/entries/preview", params=loc)
    call("POST", "/inventory/entries", json=loc | dict(kind="COUNT", version=preview["version"],
         quantity=receipt["quantity"], requestId=str(uuid4()), reason="Closing count"))
    before = call("GET", path)
    call("POST", "/returns/"+ids[0]+"/post", json=posting("DISPATCH", receipt["quantity"]), expected=409)
    assert call("GET", path) == before
    assert call("GET", source)["records"][0]["entries"] == []
