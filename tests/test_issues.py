import os
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

import pytest
import requests

from staff import create_operator
from test_receipt_audit import workspace


MON, TUE, WED, FRI = ("2020-04-06", "2020-04-07", "2020-04-08", "2020-04-10")


@pytest.fixture
def stockroom(workspace):
    call, actor, location = workspace
    sku = call("POST", "/catalog/skus", json={"name": "Mug", "code": uuid4().hex})
    location = dict(location, skuId=sku["id"])

    def receive(quantity=10, received=MON):
        draft = call("POST", "/inventory/receipts", json=dict(
            location, quantity=quantity, received=received, cost="100"))
        return call("POST", f"/inventory/receipts/{draft['id']}/post", json={"revision": 1})

    def issue(quantity=3, issued=TUE, **values):
        return dict(location, quantity=quantity, issued=issued,
                    reason="DISPLAY_SAMPLE", note="Showroom display") | values

    def stock(cutoff=None):
        filters = dict(location)
        if cutoff:
            filters["cutoff"] = cutoff
        return call("GET", "/inventory/stock", params=filters)

    return call, actor, receive, issue, stock


def test_issue_trace_edits_and_replay(stockroom):
    call, actor, receive, issue, stock = stockroom
    receipt = receive()
    draft = call("POST", "/inventory/issues", json=issue(2, reason="INTERNAL_USE"))
    path = "/inventory/issues/" + draft["id"]
    edited = call("PUT", path, json=issue(revision=1))
    assert edited["revision"] == 2
    assert edited["events"][-1]["changes"] == [
        {"field": "Quantity", "before": "2", "after": "3"},
        {"field": "Reason", "before": "INTERNAL_USE", "after": "DISPLAY_SAMPLE"},
    ]
    assert edited["events"][-1]["actorId"] == actor
    assert call("PUT", path, json=issue(revision=2, note=" Showroom display ")) == edited
    call("PUT", path, expected=409, json=issue(revision=1))
    call("POST", path + "/post", expected=409, json={"revision": 1})
    assert call("GET", path) == edited
    assert stock()["onHand"] == 10
    posted = call("POST", path + "/post", json={
        "revision": 2, "actorId": "fake", "postedAt": "2000-01-01"})
    assert posted["events"][-1]["actorId"] == actor
    assert posted["postedAt"] > "2020"
    assert posted["events"][-1]["at"] == posted["postedAt"]
    assert posted == call("POST", path + "/post", json={"revision": 2})
    call("PUT", path, expected=409, json=issue(revision=2))
    assert call("GET", path) == posted
    assert stock(MON)["onHand"] == 10
    closing = stock(TUE)
    assert closing["onHand"] == 7
    debit, credit = closing["movements"]
    assert (debit["issueId"], debit["quantity"]) == (draft["id"], -3)
    assert (credit["receiptId"], credit["quantity"]) == (receipt["id"], 10)


def test_late_issue_checks_every_daily_close(stockroom):
    call, _, receive, issue, stock = stockroom
    receive()
    existing = call("POST", "/inventory/issues", json=issue(8, WED))
    call("POST", f"/inventory/issues/{existing['id']}/post", json={"revision": 1})
    receive(10, FRI)
    draft = call("POST", "/inventory/issues", json=issue())
    path = "/inventory/issues/" + draft["id"]
    error = call("POST", path + "/post", expected=409, json={"revision": 1})
    assert WED in error["message"] and "Available: 2" in error["message"]
    assert call("GET", path) == draft
    assert [stock(day)["onHand"] for day in (TUE, WED, FRI)] == [10, 2, 12]
    edited = call("PUT", path, json=issue(2, revision=1))
    call("POST", path + "/post", json={"revision": edited["revision"]})
    assert [stock(day)["onHand"] for day in (TUE, WED, FRI)] == [8, 0, 10]


def test_validation_insufficiency_and_exact_stock(stockroom):
    call, _, receive, issue, stock = stockroom
    receive()
    for values in (issue(0), issue(-1), issue(1.1), issue(reason="WRONG"),
                   issue(reason="OTHER", note=" ")):
        call("POST", "/inventory/issues", expected=422, json=values)
    for qty, day, status in ((11, TUE, 409), (1, "2020-04-05", 409), (1, "2099-01-01", 422)):
        draft = call("POST", "/inventory/issues", json=issue(qty, day))
        path = "/inventory/issues/" + draft["id"]
        call("POST", path + "/post", expected=status, json={"revision": 1})
        assert call("GET", path) == draft
    draft = call("POST", "/inventory/issues", json=issue(10, MON))
    path = f"/inventory/issues/{draft['id']}/post"
    first = call("POST", path, json={"revision": 1})
    assert call("POST", path, json={"revision": 1}) == first
    assert stock()["onHand"] == 0


@pytest.mark.parametrize(("same_draft", "quantity", "statuses", "balance"), [
    (True, 3, [200, 200], 7),
    (False, 6, [200, 409], 4),
    (False, 3, [200, 200], 4),
])
def test_concurrent_issues(stockroom, same_draft, quantity, statuses, balance):
    call, _, receive, issue, stock = stockroom
    receive()
    first = call("POST", "/inventory/issues", json=issue(quantity))
    second = first if same_draft else call("POST", "/inventory/issues", json=issue(quantity))
    barrier = Barrier(2)

    def post(draft):
        barrier.wait(timeout=5)
        try:
            return 200, call("POST", f"/inventory/issues/{draft['id']}/post", json={"revision": 1})
        except requests.HTTPError as exc:
            return exc.response.status_code, exc.response.json()

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(post, (first, second)))
    assert sorted(status for status, _ in results) == statuses
    if same_draft:
        assert results[0] == results[1]
    closing = stock()
    assert closing["onHand"] == balance
    assert len(closing["movements"]) == (3 if not same_draft and quantity == 3 else 2)
    for draft in (first, second):
        detail = call("GET", f"/inventory/issues/{draft['id']}")
        assert sum(e["action"] == "issue.posted" for e in detail["events"]) == int(bool(detail["postedAt"]))


def test_issue_access_and_revoked_replay(stockroom):
    call, _, receive, issue, stock = stockroom
    receive()
    org = call("GET", "/organizations")[0]["organization"]["id"]
    base = os.environ["PQERP_TEST_URL"].rstrip("/") + "/api"
    draft = call("POST", "/inventory/issues", json=issue())
    collection = "/inventory/issues"
    path = collection + "/" + draft["id"]

    with requests.Session() as other:
        def send(method, route, status, **options):
            result = other.request(method, base + route, timeout=10, **options)
            assert result.status_code == status, result.text
            return result.json()

        user = send("POST", "/auth/sign-up/email", 200, json={
            "name": "Operator", "email": f"{uuid4()}@example.test", "password": str(uuid4()),
        })["user"]
        other_org = send("POST", "/organizations", 201, json={
            "name": "Another organization", "warehouse": "Other", "currency": "INR",
            "timezone": "Asia/Kolkata",
        })
        other.headers["X-Organization"] = other_org["id"]
        assert send("GET", collection, 200) == []
        send("GET", path, 404)
        send("PUT", path, 404, json=issue(revision=1))
        send("POST", path + "/post", 404, json={"revision": 1})
        send("POST", collection, 404, json=issue())

        user = create_operator(call, other, base)
        other.headers["X-Organization"] = org
        send("GET", path, 200)
        call("DELETE", "/organizations/members/" + user["id"], json={})
        send("POST", path + "/post", 401, json={"revision": 1})
        assert call("GET", path) == draft
        assert stock()["onHand"] == 10

        call("POST", path + "/post", json={"revision": 1})
        send("POST", path + "/post", 401, json={"revision": 1})
        assert stock()["onHand"] == 7
