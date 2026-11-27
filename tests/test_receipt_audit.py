"""API regressions for edits to an unposted receipt in a dedicated test workspace."""
import os
from uuid import uuid4

import pytest
import requests


@pytest.fixture(scope="module")
def workspace():
    url = os.environ.get("PQERP_TEST_URL")
    if not url:
        pytest.fail("Set PQERP_TEST_URL to the isolated test server origin.")
    base = url.rstrip("/") + "/api"
    with requests.Session() as client:
        def call(method, path, *, expected=None, **kwargs):
            response = client.request(method, base + path, timeout=10, **kwargs)
            if expected is None:
                response.raise_for_status()
            else:
                assert response.status_code == expected, response.text
            return response.json()

        account = call("POST", "/auth/sign-up/email", json={
            "name": "Audit verifier", "email": f"{uuid4()}@example.test",
            "password": str(uuid4()),
        })["user"]
        org = call("POST", "/organizations", json={
            "name": "Audit verification", "warehouse": "Main",
            "currency": "INR", "timezone": "Asia/Kolkata",
        })
        client.headers["X-Organization"] = org["id"]
        warehouse = call("GET", "/organizations")[0]["organization"]["warehouses"][0]
        sku = call("POST", "/catalog/skus", json={"name": "Travel mug", "code": "MUG"})
        yield call, account["id"], {"skuId": sku["id"], "warehouseId": warehouse["id"]}


@pytest.fixture
def receipt(workspace):
    call, actor, location = workspace
    values = dict(location, received="2020-04-06", quantity=10, cost="120", reference="")
    saved = call("POST", "/inventory/receipts", json=values)
    return call, actor, values, "/inventory/receipts/" + saved["id"]


def test_saved_price_changes_remain_attributable_after_posting(receipt):
    call, actor, values, path = receipt
    for rev, (before, after) in enumerate([("120", "125"), ("125", "125.50")], 1):
        call("PUT", path, json=dict(values, cost=after, revision=rev))
        draft = call("GET", path)
        assert draft["movement"] is None
        event = draft["events"][-1]
        assert (event["action"], event["actorId"], event["revision"]) == (
            "receipt.edited", actor, rev + 1)
        assert event["at"]
        assert event["changes"] == [{"field": "Unit cost", "before": f"INR {before}",
                                     "after": f"INR {draft['cost']}"}]
        assert float(draft["cost"]) == float(after)
    for _ in range(2):
        call("POST", path + "/post", json={"revision": 3})
    posted = call("GET", path)
    assert posted["movement"]["quantity"] == 10
    assert [e["action"] for e in posted["events"]] == [
        "receipt.created", "receipt.edited", "receipt.edited", "receipt.posted"]
    call("PUT", path, expected=409, json=dict(values, revision=3))
    assert call("GET", path)["events"] == posted["events"]


def test_equivalent_cost_and_rejected_edits_leave_audit_intact(receipt):
    call, _, values, path = receipt
    call("PUT", path, json=dict(values, cost="120.0000", revision=1))
    unchanged = call("GET", path)
    assert unchanged["revision"] == 1
    assert [e["action"] for e in unchanged["events"]] == ["receipt.created"]
    call("PUT", path, json=dict(values, cost="125", revision=1))
    saved = call("GET", path)
    call("PUT", path, expected=409, json=dict(values, cost="130", revision=1))
    call("PUT", path, expected=422, json=dict(values, cost="-1", revision=2))
    assert call("GET", path) == saved
