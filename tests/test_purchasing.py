import os
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
import requests

from staff import create_operator
from test_receipt_audit import workspace


@pytest.fixture
def purchase(workspace):
    call, _, _ = workspace
    org = call("GET", "/organizations")[0]["organization"]
    wh = call("POST", "/organizations/warehouses", json={"name": uuid4().hex})["id"]
    skus = [call("POST", "/catalog/skus", json={"name": name, "code": uuid4().hex})["id"]
            for name in ["Blue mug", "Kraft notebook"]]
    supplier = call("POST", "/purchasing/suppliers", json={"name": uuid4().hex})
    data = dict(reference=uuid4().hex, supplierId=supplier["id"], warehouseId=wh, lines=[
        dict(skuId=skus[0], ordered=10, price="125"), dict(skuId=skus[1], ordered=5, price="45")])
    draft = call("POST", "/purchasing/orders", json=data)
    path = "/purchasing/orders/" + draft["id"]
    payload = dict(requestId=str(uuid4()), received="2020-04-06", reference="DEL-01",
                   lines=[dict(lineId=l["id"], quantity=q, cost=l["price"]) for l, q in zip(draft["lines"], (6, 5))])
    return call, org, path, data, payload


@pytest.mark.parametrize("cancel", [False, True])
def test_partial_delivery_and_remainder(purchase, cancel):
    call, org, path, data, payload = purchase
    def stocks():
        return [call("GET", "/inventory/stock", params=dict(skuId=l["skuId"], warehouseId=data["warehouseId"])) for l in data["lines"]]
    call("POST", path + "/confirm", json={})
    assert [s["onHand"] for s in stocks()] == [0, 0]
    route = path + "/deliveries"
    first = call("POST", route, json=payload)
    partial = call("GET", path)
    assert [l["outstanding"] for l in partial["lines"]] == [4, 0]
    rows = stocks()
    assert [s["onHand"] for s in rows] == [6, 5]
    receipt_paths = ["/inventory/receipts/" + r["receiptId"] for r in first["receipts"]]
    receipts = [call("GET", p) for p in receipt_paths]
    assert call("POST", route, json=payload) == first
    assert [call("GET", p) for p in receipt_paths] == receipts
    assert call("GET", path) == partial and stocks() == rows
    call("POST", route, json=payload | {"reference": "changed"}, expected=409)
    if cancel:
        closed = call("POST", path+"/cancel", json=dict(reason="Supplier shortfall", revision=partial["revision"]))
        assert [l["cancelled"] for l in closed["lines"]] == [4, 0]
        assert stocks() == rows
    else:
        final = payload | dict(requestId=str(uuid4()), lines=[payload["lines"][0] | {"quantity": 4}])
        with ThreadPoolExecutor(2) as pool:
            def attempt(key):
                try:
                    call("POST", route, json=final | {"requestId": key})
                    return 200
                except requests.HTTPError as error:
                    return error.response.status_code
            assert sorted(pool.map(attempt, [str(uuid4()), str(uuid4())])) == [200, 409]
        closed = call("GET", path)
        assert [s["onHand"] for s in stocks()] == [10, 5]
    assert closed["status"] == "Closed" and all(l["outstanding"] == 0 for l in closed["lines"])
    links = {r["receiptId"]: (d["id"], r["lineId"]) for d in closed["deliveries"] for r in d["receipts"]}
    for s in stocks():
        for movement in s["movements"]:
            purchase = movement["receipt"]["purchase"]
            assert (purchase["deliveryId"], purchase["lineId"]) == links[movement["receiptId"]]
    move = rows[0]["movements"][0]
    call("POST", "/inventory/entries", json=dict(kind="REVERSAL", movementId=move["id"], skuId=data["lines"][0]["skuId"],
         warehouseId=data["warehouseId"], reason="Wrong delivery", effective="2020-04-07", requestId=str(uuid4())))
    assert call("GET", path)["lines"][0]["outstanding"] == 6


def test_permissions_closure_and_rollback(purchase):
    call, org, path, data, payload = purchase
    base = os.environ["PQERP_TEST_URL"] + "/api"
    with requests.Session() as worker:
        user = create_operator(call, worker, base)
        worker.headers["X-Organization"] = org["id"]
        assert worker.post(base+path+"/confirm", json={}).status_code == 403
        assert worker.post(base+path+"/cancel", json={"revision":1, "reason":"Duplicate"}).status_code == 403
        assert worker.post(base+path+"/deliveries", json=payload).status_code == 409
        wh = "/organizations/warehouses/"+data["warehouseId"]+"/status"
        call("PUT", wh, json={"active":False}, expected=409)
        call("PATCH", "/organizations/members/"+user["id"], json={"role":"Admin"})
        assert worker.post(base+path+"/confirm", json={}).status_code == 200
        call("PATCH", "/organizations/members/"+user["id"], json={"role":"Operator"})
        assert worker.post(base+path+"/confirm", json={}).status_code == 403
        call("PUT", wh, json={"active":False}, expected=409)
        # Close the second posting line's date so the first receipt has already posted inside the transaction.
        order = call("GET", path)
        last = max(order["lines"], key=lambda l: l["id"])
        selection = dict(warehouseId=data["warehouseId"], skuId=last["skuId"], effective=payload["received"])
        preview = call("GET", "/inventory/entries/preview", params=selection)
        call("POST", "/inventory/entries", json=selection | dict(kind="COUNT", quantity=0, version=preview["version"], reason="Verified empty", requestId=str(uuid4())))
        prior = call("GET", "/inventory/receipts")
        call("POST", path+"/deliveries", json=payload, expected=409)
        assert call("GET", "/inventory/receipts") == prior and call("GET", path) == order
        payload["received"] = "2020-04-07"
        assert worker.post(base+path+"/deliveries", json=payload).status_code == 200
        call("DELETE", "/organizations/members/"+user["id"], json={})
        assert worker.post(base+path+"/deliveries", json=payload).status_code == 401
    other = call("POST", "/organizations", json=dict(name="Other",warehouse="Main",currency="INR",timezone="Asia/Kolkata"))
    headers = {"X-Organization":other["id"]}
    call("GET", path, headers=headers, expected=404)
    call("POST", path+"/deliveries", headers=headers, json=payload, expected=404)


def test_warehouse_closure_competes_with_new_order(purchase):
    call, _, _, data, _ = purchase
    warehouse = call("POST", "/organizations/warehouses", json={"name":uuid4().hex})["id"]
    def create():
        return call("POST","/purchasing/orders",json=data | {"reference":uuid4().hex,"warehouseId":warehouse})
    def close():
        return call("PUT","/organizations/warehouses/"+warehouse+"/status",json={"active":False})
    with ThreadPoolExecutor(2) as pool:
        results = [pool.submit(operation) for operation in (create,close)]
        statuses = []
        for result in results:
            try:
                result.result()
                statuses.append(200)
            except requests.HTTPError as error:
                statuses.append(error.response.status_code)
    assert sorted(statuses) == [200,409]


@pytest.mark.parametrize("outcome", ["approved", "rejected", "later_count", "cancelled"])
def test_post_count_arrival_review(purchase, outcome):
    call, org, path, data, payload = purchase
    call("POST", path + "/confirm", json={})
    def count(day):
        selection = dict(warehouseId=data["warehouseId"], skuId=data["lines"][1]["skuId"], effective=day)
        preview = call("GET", "/inventory/entries/preview", params=selection)
        call("POST", "/inventory/entries", json=selection | dict(kind="COUNT", quantity=0,
             version=preview["version"], reason="Dock count", requestId=str(uuid4())))
    count(payload["received"])
    route = path + "/arrival-reviews"
    submission = payload | dict(arrivalTime="16:30", evidence="Dock log signed after count")
    base = os.environ["PQERP_TEST_URL"] + "/api"
    with requests.Session() as worker:
        create_operator(call, worker, base)
        worker.headers["X-Organization"] = org["id"]
        response = worker.post(base+route, json=submission)
        assert response.status_code == 200, response.text
        review = response.json()
        assert call("POST", route, json=submission) == review
        call("POST", route, json=submission | dict(requestId=str(uuid4())), expected=409)
        call("POST", route, json=submission | dict(arrivalTime="17:00"), expected=409)
        decide = route + "/" + review["id"] + "/decision"
        body = dict(decision="approved", reason="Signed packing slip checked", excludedFromCount=True)
        assert worker.post(base+decide, json=body).status_code == 403
    order = call("GET", path)
    assert not order["deliveries"] and [l["outstanding"] for l in order["lines"]] == [10,5]
    if outcome == "later_count":
        count("2020-04-07")
    if outcome == "cancelled":
        call("POST", path+"/cancel", json=dict(revision=order["revision"],reason="Order cancelled"))
    if outcome in ["later_count", "cancelled"]:
        before = call("GET", path)
        receipts = call("GET", "/inventory/receipts")
        call("POST", decide, json=body, expected=409)
        assert before == call("GET", path) and receipts == call("GET", "/inventory/receipts")
        return
    if outcome == "rejected":
        body = dict(decision="rejected", reason="Already on the count sheet")
    result = call("POST", decide, json=body)
    after = call("GET", path)
    assert call("POST", decide, json=body) == result and call("GET", path) == after
    assert [l["received"] for l in after["lines"]] == ([6,5] if outcome == "approved" else [0,0])
    assert len(after["deliveries"]) == int(outcome == "approved")


def test_two_reviews_compete_for_four_mugs(purchase):
    call, _, path, data, payload = purchase
    call("POST", path + "/confirm", json={})
    for line in data["lines"]:
        location = dict(warehouseId=data["warehouseId"], skuId=line["skuId"], effective=payload["received"])
        preview = call("GET", "/inventory/entries/preview", params=location)
        call("POST", "/inventory/entries", json=location | dict(kind="COUNT", quantity=0,
             version=preview["version"], reason="Warehouse closed", requestId=str(uuid4())))

    route = path + "/arrival-reviews"
    def slip(qty, reference):
        return payload | dict(requestId=str(uuid4()), reference=reference, arrivalTime="16:30",
                              evidence="Dock log", lines=[payload["lines"][0] | dict(quantity=qty)])

    approve = dict(decision="approved", reason="Confirmed excluded", excludedFromCount=True)
    first = call("POST", route, json=slip(6, "SLIP-01"))
    call("POST", route + "/" + first["id"] + "/decision", json=approve)
    before = call("GET", path)
    assert [line["outstanding"] for line in before["lines"]] == [4, 5]
    call("POST", route, json=slip(6, "SLIP-02"), expected=409)
    call("POST", route, json=slip(4, "SLIP-01"), expected=409)
    assert call("GET", path) == before

    pending = [call("POST", route, json=slip(4, ref)) for ref in ["SLIP-02", "SLIP-03"]]
    def approve_review(review):
        try:
            return call("POST", route + "/" + review["id"] + "/decision", json=approve)
        except requests.HTTPError as error:
            assert error.response.status_code == 409
            return None
    with ThreadPoolExecutor(2) as pool:
        winners = [review for review in pool.map(approve_review, pending) if review]
    assert len(winners) == 1
    after = call("GET", path)
    assert approve_review(winners[0]) == winners[0]
    assert call("GET", path) == after
    assert [line["outstanding"] for line in after["lines"]] == [0, 5]
    assert len(after["deliveries"]) == 2
    stock = call("GET", "/inventory/stock", params=dict(
        warehouseId=data["warehouseId"], skuId=data["lines"][0]["skuId"]))
    assert stock["onHand"] == 10
    assert sorted(m["quantity"] for m in stock["movements"] if m.get("receiptId")) == [4, 6]
