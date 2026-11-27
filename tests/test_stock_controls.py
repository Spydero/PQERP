from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from test_receipt_audit import workspace


def test_open_transfer_reverse_and_close(workspace):
    call, actor, loc = workspace
    main = loc["warehouseId"]
    status = lambda w: f"/organizations/warehouses/{w}/status"
    call("PUT", status(main), expected=409, json={"active": False})
    dest = call("POST", "/organizations/warehouses", json={"name": "Showroom"})["id"]
    entry = dict(loc, kind="OPENING", quantity=7, unitCost="125.50", reason="Approved opening sheet",
                 requestId=str(uuid4()), effective="2020-04-01")
    path = "/inventory/entries"
    opening = call("POST", path, json=entry)
    assert opening["actorId"] == actor and opening["unitCost"] == "125.5"
    assert call("POST", path, json=entry)["id"] == opening["id"]
    call("POST", path, expected=409, json=entry | {"requestId": str(uuid4())})
    transfer = call("POST", "/inventory/transfers", json=dict(skuId=loc["skuId"], sourceId=main,
                    destinationId=dest, quantity=3, transferred="2020-04-02"))
    post = f"/inventory/transfers/{transfer['id']}/post"
    call("POST", post, json={"revision": 1})

    def stock(w):
        return call("GET", "/inventory/stock", params=loc | {"warehouseId": w})

    left, right = stock(main), stock(dest)
    assert [left["onHand"], right["onHand"]] == [4, 3]
    assert left["movements"][0]["transferId"] == right["movements"][0]["transferId"] == transfer["id"]
    assert "3" in call("PUT", status(dest), expected=409, json={"active": False})["message"]
    rev = dict(loc, kind="REVERSAL", effective="2020-04-04", movementId=left["movements"][0]["id"],
               requestId=str(uuid4()), reason="Incorrect destination")
    adjust = dict(loc, warehouseId=dest, kind="ADJUSTMENT", effective="2020-04-05", quantity=-1,
                  requestId=str(uuid4()), reason="Broken")
    call("POST", path, json=adjust)
    call("POST", path, expected=409, json=rev)
    assert [stock(main)["onHand"], stock(dest)["onHand"]] == [4, 2]
    call("POST", path, json=adjust | {"quantity": 1, "requestId": str(uuid4()), "reason": "Reconciled"})
    reversal = call("POST", path, json=rev)
    assert {m["original"]["transferId"] for m in reversal["movements"]} == {transfer["id"]}
    assert sorted(m["quantity"] for m in reversal["movements"]) == [-3, 3]
    call("POST", path, expected=409, json=rev | {"requestId": str(uuid4())})
    assert call("PUT", status(dest), json={"active": False})["active"] is False
    assert [stock(main)["onHand"], stock(dest)["onHand"]] == [7, 0]
    call("POST", post, json={"revision": 1})
    assert call("POST", post, json={"revision": 1})["id"] == transfer["id"]
    call("POST", path, expected=409, json=adjust | {"requestId": str(uuid4())})
    assert call("PUT", status(dest), json={"active": True})["active"] is True


def test_count_review_and_date_barrier(workspace):
    call, _, loc = workspace
    sku = call("POST", "/catalog/skus", json={"code": uuid4().hex, "name": "Counted mug"})
    loc = loc | {"skuId": sku["id"]}
    path = "/inventory/entries"
    sel = dict(loc, effective="2020-06-01")
    version = lambda: call("GET", path + "/preview", params=sel)["version"]
    count = dict(sel, requestId=str(uuid4()), reason="Shelf count", quantity=3, kind="COUNT", version=version())
    call("POST", path, json=dict(sel, requestId=str(uuid4()), reason="Signed sheet", quantity=4,
                                 kind="OPENING", unitCost="90"))
    call("POST", path, expected=409, json=count)
    count["version"] = version()
    with ThreadPoolExecutor(2) as pool:
        first, second = pool.map(lambda _: call("POST", path, json=count), range(2))
    assert first["id"] == second["id"]
    assert first["expected"] == "4" and first["movements"][0]["quantity"] == -1
    for date in ("2020-05-31", "2020-06-01"):
        doc = call("POST", "/inventory/receipts", json=dict(loc, received=date, quantity=1, cost="10"))
        call("POST", f"/inventory/receipts/{doc['id']}/post", expected=409, json={"revision": 1})
    sel["effective"] = "2020-06-02"
    observed = call("POST", path, json=count | sel | {"requestId": str(uuid4()), "version": version()})
    assert observed["movements"] == [] and observed["expected"] == "3"


@pytest.mark.parametrize("kind", ["receipts", "issues", "transfers"])
def test_cancel_releases_open_draft(workspace, kind):
    call, actor, loc = workspace
    dest = call("POST", "/organizations/warehouses", json={"name": uuid4().hex})["id"]
    status = f"/organizations/warehouses/{dest}/status"
    data = {"receipts": dict(received="2020-04-01", cost="10", warehouseId=dest),
            "issues": dict(issued="2020-04-01", reason="INTERNAL_USE", warehouseId=dest),
            "transfers": dict(transferred="2020-04-01", sourceId=loc["warehouseId"], destinationId=dest)}[kind]
    path = "/inventory/" + kind
    fields = dict(data, quantity=1, skuId=loc["skuId"])
    doc = call("POST", path, json=fields)
    docpath = path + "/" + doc["id"]
    call("PUT", status, expected=409, json={"active": False})
    cancel = {"revision": 1, "reason": "Created by mistake"}
    call("POST", docpath + "/cancel", expected=409, json=cancel | {"revision": 2})
    event = call("POST", docpath + "/cancel", json=cancel)
    assert event["actorId"] == actor and event["changes"][0]["after"] == cancel["reason"]
    assert call("POST", docpath + "/cancel", json=cancel)["id"] == event["id"]
    call("POST", docpath + "/post", expected=409, json={"revision": 1})
    call("PUT", docpath, expected=409, json=fields | {"revision": 1})
    call("PUT", status, json={"active": False})
    call("POST", path, expected=409, json=fields)
    assert call("GET", docpath)["cancelledAt"]


def test_racing_warehouse_closures_and_draft_creation(workspace):
    from requests import HTTPError
    call, _, _ = workspace
    org = call("POST", "/organizations", json=dict(name="Closure race", warehouse="First",
               currency="INR", timezone="Asia/Kolkata"))
    headers = {"X-Organization": org["id"]}
    first = next(m["organization"]["warehouses"][0]["id"] for m in call("GET", "/organizations")
                 if m["organization"]["id"] == org["id"])
    second = call("POST", "/organizations/warehouses", headers=headers, json={"name": "Second"})["id"]

    def race(fn, pair):
        def attempt(value):
            try:
                return fn(value)
            except HTTPError as e:
                assert e.response.status_code == 409
                return None
        with ThreadPoolExecutor(2) as pool:
            return list(pool.map(attempt, pair))

    def status(w, active=False):
        return call("PUT", f"/organizations/warehouses/{w}/status", headers=headers, json={"active": active})

    results = race(status, [first, second])
    [closed] = [w["id"] for w in results if w]
    status(closed, True)
    sku = call("POST", "/catalog/skus", headers=headers, json={"name": "Mug", "code": "MUG"})
    fields = dict(warehouseId=closed, skuId=sku["id"], quantity=1, received="2020-06-01", cost="1")
    results = race(lambda op: status(closed) if op == "close" else
                   call("POST", "/inventory/receipts", headers=headers, json=fields), ["close", "draft"])
    assert sum(bool(result) for result in results) == 1


def test_racing_cancel_and_post(workspace):
    from requests import HTTPError
    call, _, loc = workspace
    doc = call("POST", "/inventory/receipts", json=dict(loc, quantity=1, received="2020-07-01", cost="2"))
    path = "/inventory/receipts/" + doc["id"]
    def act(action):
        try:
            call("POST", path + "/" + action, json={"revision": 1, "reason": "Duplicate"})
            return True
        except HTTPError as e:
            assert e.response.status_code == 409
            return False
    with ThreadPoolExecutor(2) as pool:
        posted, cancelled = pool.map(act, ["post", "cancel"])
    final = call("GET", path)
    assert posted != cancelled
    assert bool(final["movement"]) == bool(final["postedAt"]) == posted
    assert bool(final["cancelledAt"]) == cancelled
