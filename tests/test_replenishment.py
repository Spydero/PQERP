"""Exercise planning through the authenticated API on the isolated test server."""
import os
from uuid import uuid4

import pytest
import requests

from staff import create_operator
from test_purchasing import purchase
from test_receipt_audit import workspace
from test_sales import sales


PLAN = "/inventory/reports/replenishment"
TARGET = dict(kind="target", reorderLevel=15, target=30)


def position(call, pair):
    rows = call("GET", PLAN)["rows"]
    matches = [r for r in rows if all(r[k] == v for k, v in pair.items())]
    assert len(matches) == 1
    return matches[0]


def selection(row, supplier, quantity):
    return dict(key=row["key"], version=row["version"], supplierId=supplier,
                reference=uuid4().hex, quantity=quantity, price="125",
                reviewed=False, reason="")


@pytest.fixture
def planning(purchase):
    call, _, _, data, _ = purchase
    pair = dict(warehouseId=data["warehouseId"], skuId=data["lines"][0]["skuId"])
    assert position(call, pair)["coverage"] is None
    call("PUT", PLAN + "/policy", json=dict(pair, revision=0, policy=TARGET))
    return call, pair, data["supplierId"]


@pytest.mark.parametrize("cancel", [False, True])
def test_incoming_tracks_only_outstanding_confirmed_units(planning, purchase, cancel):
    call, pair, _ = planning
    _, _, order, _, delivery = purchase

    def check(available, incoming, required, remaining):
        row = position(call, pair)
        assert (row["available"], row["incoming"]) == (available, incoming)
        assert (row["coverage"]["required"], row["coverage"]["remaining"]) == (required, remaining)

    check(0, 0, 30, 20)
    call("POST", order + "/confirm", json={})
    check(0, 10, 20, 20)
    call("POST", order + "/deliveries", json=delivery)
    check(6, 4, 20, 20)
    if cancel:
        revision = call("GET", order)["revision"]
        call("POST", order + "/cancel", json=dict(reason="Short delivery", revision=revision))
        check(6, 0, 24, 24)
    else:
        final = dict(delivery, requestId=str(uuid4()), reference="FINAL",
                     lines=[dict(delivery["lines"][0], quantity=4)])
        call("POST", order + "/deliveries", json=final)
        check(10, 0, 20, 20)


def test_overlap_supplier_override_retry_and_history(planning):
    call, pair, supplier = planning
    call("PUT", PLAN + "/supplier", json=dict(
        supplierId=supplier, skuId=pair["skuId"], minimum=31, multiple=6,
        previous=dict(minimum=0, multiple=1)))
    # The existing ten clear this lower trigger but leave twenty to target.
    call("PUT", PLAN + "/policy", json=dict(pair, revision=1, policy=dict(TARGET, reorderLevel=5)))
    row = position(call, pair)
    assert row["coverage"]["draftsClearTrigger"] is True
    assert row["coverage"]["remaining"] == 20
    line = selection(row, supplier, 20)
    request = dict(requestId=str(uuid4()), lines=[line])
    call("POST", PLAN + "/drafts", json=request, expected=409)
    line["reviewed"] = True
    call("POST", PLAN + "/drafts", json=request, expected=400)
    line["reason"] = "Only the remaining gap is needed"
    drafts = call("POST", PLAN + "/drafts", json=request)
    assert call("POST", PLAN + "/drafts", json=request) == drafts
    changed = dict(request, lines=[dict(line, quantity=21)])
    call("POST", PLAN + "/drafts", json=changed, expected=409)
    current = position(call, pair)
    assert current["available"] == current["incoming"] == current["coverage"]["remaining"] == 0
    assert current["coverage"]["required"] == 30
    events = [e for e in call("GET", PLAN + "/history") if e["target"] == request["requestId"]]
    assert len(events) == 1
    changes = events[0]["changes"]
    assert changes["drafts"] == drafts
    evidence, = changes["evidence"]
    assert evidence["suggested"] == 36
    assert evidence["selection"]["reason"] == line["reason"]
    assert evidence["row"]["coverage"]["remaining"] == 20


def test_policy_revision_and_stale_worksheet(planning):
    call, pair, supplier = planning
    line = dict(selection(position(call, pair), supplier, 20), reviewed=True)
    fixed = dict(pair, revision=1, policy=dict(kind="fixed", reorderLevel=15, quantity=12))
    call("PUT", PLAN + "/policy", json=fixed)
    call("PUT", PLAN + "/policy", json=dict(fixed, policy=TARGET), expected=409)
    call("POST", PLAN + "/drafts", json=dict(requestId=str(uuid4()), lines=[line]), expected=409)
    row = position(call, pair)
    assert row["coverage"]["required"] == 12
    assert len(row["coverage"]["drafts"]) == 1


def test_two_warehouse_conversion_rolls_back_and_can_retry(planning, workspace):
    call, pair, supplier = planning
    other = dict(pair, warehouseId=workspace[2]["warehouseId"])
    assert position(call, other)["policy"]["kind"] == "disabled"
    call("PUT", PLAN + "/policy", json=dict(other, revision=0, policy=TARGET))
    first = dict(selection(position(call, pair), supplier, 20), reviewed=True)
    second = dict(selection(position(call, other), supplier, 30), reference=first["reference"])
    request = dict(requestId=str(uuid4()), lines=[first, second])
    call("POST", PLAN + "/drafts", json=request, expected=409)
    assert len(position(call, pair)["coverage"]["drafts"]) == 1
    assert position(call, other)["coverage"]["drafts"] == []
    assert all(e["target"] != request["requestId"] for e in call("GET", PLAN + "/history"))
    second["reference"] = uuid4().hex
    drafts = call("POST", PLAN + "/drafts", json=request)
    assert {d["reference"] for d in drafts} == {first["reference"], second["reference"]}


def test_reader_cannot_write_and_loses_access_on_revocation(planning, purchase):
    call, pair, supplier = planning
    base = os.environ["PQERP_TEST_URL"].rstrip("/") + "/api"
    with requests.Session() as client:
        user = create_operator(call, client, base)
        client.headers["X-Organization"] = purchase[1]["id"]

        def assign(rights):
            role = call("POST", "/organizations/access/roles",
                        json=dict(name=uuid4().hex, rights=rights, revision=0))
            call("PUT", "/organizations/access/members/" + user["id"],
                 json=dict(accessRoleId=role["id"]))

        assign(["inventory.view", "sales.view", "purchasing.view"])
        url = base + PLAN
        assert client.get(url, timeout=10).status_code == 200
        assert client.get(url + "/history", timeout=10).status_code == 200
        policy = dict(pair, revision=1, policy=dict(kind="disabled"))
        assert client.put(url + "/policy", json=policy, timeout=10).status_code == 403
        preference = dict(pair, supplierId=supplier, previous=None)
        assert client.put(url + "/supplier", json=preference, timeout=10).status_code == 403
        line = dict(selection(position(call, pair), supplier, 20), reviewed=True)
        payload = dict(requestId=str(uuid4()), lines=[line])
        assert client.post(url + "/drafts", json=payload, timeout=10).status_code == 403
        assign(["inventory.view"])
        assert client.get(url, timeout=10).status_code == 403
        assert client.get(url + "/history", timeout=10).status_code == 403


def test_reserved_demand_and_one_fixed_batch(sales):
    call, pair, create, _ = sales
    order = create(27)
    call("POST", order + "/confirm", json={"revision": 1})
    call("PUT", PLAN + "/policy", json=dict(pair, revision=0, policy=dict(kind="demand")))
    row = position(call, pair)
    assert (row["reserved"], row["available"], row["unreservedDemand"]) == (7, 0, 20)
    assert row["immediateShortage"] == row["coverage"]["required"] == 20
    assert row["balance"] == -20
    fixed = dict(kind="fixed", reorderLevel=1, quantity=12)
    call("PUT", PLAN + "/policy", json=dict(pair, revision=1, policy=fixed))
    coverage = position(call, pair)["coverage"]
    assert coverage["required"] == 12
    assert coverage["uncoveredAfterBaseQuantity"] == 8


def test_another_organisation_cannot_reuse_planning_evidence(planning):
    call, pair, supplier = planning
    row = position(call, pair)
    origin = os.environ["PQERP_TEST_URL"].rstrip("/")
    with requests.Session() as other:
        base = origin + "/api"
        account = dict(name="Other buyer", email=f"{uuid4()}@example.test", password=str(uuid4()))
        other.post(base + "/auth/sign-up/email", headers={"Origin": origin},
                   json=account, timeout=10).raise_for_status()
        org = other.post(base + "/organizations", timeout=10, json=dict(
            name="Separate organisation", warehouse="Main", currency="INR", timezone="UTC"))
        org.raise_for_status()
        other.headers["X-Organization"] = org.json()["id"]
        url = base + PLAN
        assert other.get(url, timeout=10).json()["rows"] == []
        assert other.get(url + "/history", timeout=10).json() == []
        line = dict(selection(row, supplier, 20), reviewed=True)
        payload = dict(requestId=str(uuid4()), lines=[line])
        assert other.post(url + "/drafts", json=payload, timeout=10).status_code == 409

        def create(path, **data):
            response = other.post(base + path, json=data, timeout=10)
            response.raise_for_status()
            return response.json()["id"]

        foreign_sku = create("/catalog/skus", name="Other mug", code="MUG")
        foreign_supplier = create("/purchasing/suppliers", name="Other supplier")
        for sku_id, supplier_id in [(foreign_sku, supplier), (pair["skuId"], foreign_supplier)]:
            key = dict(skuId=sku_id, supplierId=supplier_id)
            preference = dict(key, warehouseId=pair["warehouseId"], previous=None)
            rules = dict(key, minimum=0, multiple=1, previous=dict(minimum=0, multiple=1))
            for body in (preference, rules):
                error = call("PUT", PLAN + "/supplier", json=body, expected=404)
                expected = "SKU not found." if sku_id == foreign_sku else "Supplier not found."
                assert error["message"] == expected
        assert other.get(url + "/history", timeout=10).json() == []
    assert position(call, pair)["version"] == row["version"]


def test_confirmed_supply_at_trigger_stops_buying_without_creating_stock(planning, purchase):
    call, pair, _ = planning
    order = purchase[2]
    policy = dict(TARGET, reorderLevel=10)
    call("PUT", PLAN + "/policy", json=dict(pair, revision=1, policy=policy))
    assert position(call, pair)["coverage"]["required"] == 30
    call("POST", order + "/confirm", json={})
    row = position(call, pair)
    assert row["available"] == 0
    assert row["incoming"] == row["balance"] == 10
    assert row["coverage"]["required"] == 0


def test_count_below_reservations_keeps_planning_available(sales, workspace):
    call, pair, create, balance = sales
    call("POST", create(7) + "/confirm", json={"revision": 1})
    call("PUT", PLAN + "/policy", json=dict(pair, revision=0, policy=dict(kind="demand")))
    other = position(call, workspace[2])
    assert position(call, pair)["available"] == 0
    selection = dict(pair, effective="2020-04-03")
    version = call("GET", "/inventory/entries/preview", params=selection)["version"]
    call("POST", "/inventory/entries", json=dict(
        selection, kind="COUNT", version=version, quantity=6,
        requestId=str(uuid4()), reason="Shelf count"))
    assert balance() == [6, 7, -1]
    try:
        row = position(call, pair)
        assert (row["available"], row["balance"], row["unreservedDemand"]) == (-1, -1, 0)
        assert row["immediateShortage"] == row["coverage"]["required"] == 1
        assert position(call, workspace[2]) == other
        assert balance() == [6, 7, -1]
    finally:
        call("POST", "/inventory/entries", json=dict(
            pair, effective="2020-04-04", kind="ADJUSTMENT", quantity=1,
            requestId=str(uuid4()), reason="Recovered unit"))
    assert position(call, pair)["available"] == 0


@pytest.mark.parametrize("preference", [True, False], ids=["preference", "rules"])
def test_supplier_settings_validate_references(planning, preference):
    call, pair, supplier = planning
    endpoint = PLAN + "/supplier"
    body = (dict(pair, supplierId=supplier, previous=None) if preference else
            dict(skuId=pair["skuId"], supplierId=supplier, minimum=3, multiple=2,
                 previous=dict(minimum=0, multiple=1)))
    before = position(call, pair)
    history = call("GET", PLAN + "/history")
    for field, message in [("supplierId", "Supplier not found."), ("skuId", "SKU not found.")]:
        error = call("PUT", endpoint, json={**body, field: "missing"}, expected=404)
        assert error["message"] == message
    assert position(call, pair) == before
    assert call("GET", PLAN + "/history") == history
    assert call("PUT", endpoint, json=body)["changed"]
    assert not call("PUT", endpoint, json=body)["changed"]
    stale = dict(body, supplierId=None) if preference else dict(body, minimum=4)
    call("PUT", endpoint, json=stale, expected=409)
    if preference:
        assert call("PUT", endpoint, json=dict(stale, previous=supplier))["changed"]
        assert position(call, pair)["preferred"] is None
