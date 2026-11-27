from staff import create_operator
from test_receipt_audit import workspace


def test_transfer_validation_revision_and_history(workspace):
    call, _, location = workspace
    main = location["warehouseId"]
    showroom = call("POST", "/organizations/warehouses", json={"name": "Showroom"})["id"]
    call("POST", "/organizations/warehouses", expected=409, json={"name": " showroom "})
    fields = dict(sourceId=main, destinationId=showroom, skuId=location["skuId"],
                  transferred="2020-04-07", quantity=3)
    path = "/inventory/transfers"
    for change in ({"destinationId": main}, {"quantity": 0}, {"quantity": 1.5}):
        call("POST", path, expected=422, json=fields | change)
    other = call("POST", "/organizations", json={
        "name": "Other", "warehouse": "Other", "currency": "INR", "timezone": "Asia/Kolkata"})
    warehouse = call("POST", "/organizations/warehouses", headers={"X-Organization": other["id"]},
                     json={"name": "Showroom"})
    for field in ("sourceId", "destinationId"):
        call("POST", path, expected=404, json=fields | {field: warehouse["id"]})
    draft = call("POST", path, json=fields | {"transferred": "2099-01-01"})
    path += "/" + draft["id"]
    call("GET", path, expected=404, headers={"X-Organization": other["id"]})
    call("POST", path + "/post", expected=422, json={"revision": 1})
    edited = call("PUT", path, json=fields | {"revision": 1})
    assert edited["events"][-1]["changes"][0]["field"] == "Transfer date"
    call("POST", path + "/post", expected=409, json={"revision": 1})

    def post_document(collection, data):
        doc = call("POST", "/inventory/" + collection, json=location | data)
        call("POST", f"/inventory/{collection}/{doc['id']}/post", json={"revision": 1})

    post_document("receipts", dict(quantity=7, cost="100", received="2020-04-06"))
    post_document("issues", dict(quantity=6, reason="INTERNAL_USE", issued="2020-04-08"))
    post_document("receipts", dict(quantity=7, cost="100", received="2020-04-09"))
    error = call("POST", path + "/post", expected=409, json={"revision": 2})
    assert "2020-04-08" in error["message"]
    assert call("GET", path) == edited
    call("PUT", path, json=fields | {"quantity": 1, "revision": 2})
    call("POST", path + "/post", json={"revision": 3})
    call("PUT", path, expected=409, json=fields | {"revision": 3})
    for day, expected in (("2020-04-06", [7, 0]), ("2020-04-07", [6, 1]), ("2020-04-08", [0, 1])):
        assert [call("GET", "/inventory/stock", params=location | {"warehouseId": w, "cutoff": day})["onHand"]
                for w in (main, showroom)] == expected


def test_operator_post_and_revoked_replay(workspace):
    import os
    from uuid import uuid4
    import requests

    call, _, _ = workspace
    org = call("GET", "/organizations")[0]["organization"]
    main = org["warehouses"][0]["id"]
    dest = call("POST", "/organizations/warehouses", json={"name": uuid4().hex})
    sku = call("POST", "/catalog/skus", json={"name": "Mug", "code": uuid4().hex})
    receipt = call("POST", "/inventory/receipts", json={
        "warehouseId": main, "skuId": sku["id"], "quantity": 7, "cost": "100", "received": "2020-04-06"})
    call("POST", f"/inventory/receipts/{receipt['id']}/post", json={"revision": 1})
    base = os.environ["PQERP_TEST_URL"].rstrip("/") + "/api"
    with requests.Session() as operator:
        def send(route, data, status):
            response = operator.post(base + route, json=data, timeout=10)
            assert response.status_code == status, response.text
            return response.json()

        user = create_operator(call, operator, base)
        operator.headers["X-Organization"] = org["id"]
        send("/organizations/warehouses", {"name": "Denied"}, 403)
        rename_path = base + "/organizations/warehouses/" + dest["id"]
        denied = operator.patch(rename_path, json={"name": "Denied", "previousName": dest["name"]}, timeout=10)
        assert denied.status_code == 403
        assert operator.get(rename_path + "/renames", timeout=10).status_code == 403
        assert call("GET", "/organizations/warehouses/" + dest["id"] + "/renames") == []
        draft = send("/inventory/transfers", {"skuId": sku["id"], "sourceId": main, "destinationId": dest["id"],
                                              "transferred": "2020-04-07", "quantity": 3}, 200)
        path = "/inventory/transfers/" + draft["id"]
        send(path + "/cancel", {"reason": "Duplicate", "revision": 1}, 403)
        send("/inventory/entries", {"kind": "ADJUSTMENT"}, 403)
        assert operator.put(rename_path + "/status", json={"active": False}, timeout=10).status_code == 403
        posted = send(path + "/post", {"revision": 1}, 200)
        assert posted["events"][-1]["actorId"] == user["id"]
        call("DELETE", "/organizations/members/" + user["id"], json={})
        send(path + "/post", {"revision": 1}, 401)
        assert call("GET", path) == posted

def test_warehouse_rename_rejections_and_replay(workspace):
    from uuid import uuid4
    call, _, _ = workspace
    old = uuid4().hex
    new = uuid4().hex
    warehouse = call("POST", "/organizations/warehouses", json={"name": old})
    path = "/organizations/warehouses/" + warehouse["id"]
    other = call("POST", "/organizations", json={
        "name": "Other", "warehouse": "Main", "currency": "INR", "timezone": "Asia/Kolkata"})
    fields = {"previousName": old, "name": new}
    call("PATCH", path, expected=404, headers={"X-Organization": other["id"]}, json=fields)
    call("PATCH", path, expected=422, json=fields | {"name": " "})
    call("PATCH", path, expected=409, json=fields | {"name": " main "})
    assert call("GET", path + "/renames") == []
    for _ in range(2):
        result = call("PATCH", path, json=fields)
        assert (result["id"], result["name"]) == (warehouse["id"], new)
    call("PATCH", path, expected=409, json=fields | {"name": "Stale"})
    [event] = call("GET", path + "/renames")
    assert event["changes"] == [{"field": "Name", "before": old, "after": new}]
