"""M10 API regressions. The lock probe needs psql against the isolated API database."""
import base64
import hmac
import json
import os
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
import requests

from staff import create_operator
from test_receipt_audit import workspace


def test_restricted_stock_reader(workspace):
    call, _, loc = workspace
    base = os.environ["PQERP_TEST_URL"].rstrip("/") + "/api"
    org = call("GET", "/organizations")[0]["organization"]["id"]
    call("POST", "/inventory/entries", json=dict(
        loc, kind="OPENING", quantity=9, unitCost="1", effective="2020-01-01",
        reason="Opening", requestId=str(uuid4())))
    other = call("POST", "/organizations", json=dict(
        name="Other", warehouse="Main", currency="INR", timezone="UTC"))
    call("POST", "/catalog/skus", headers={"X-Organization": other["id"]},
         json=dict(code="PRIVATE", name="Other item"))
    with requests.Session() as staff:
        user = create_operator(call, staff, base)
        staff.headers["X-Organization"] = org

        def assign(right):
            role = call("POST", "/organizations/access/roles",
                        json=dict(name=uuid4().hex, rights=[right], revision=0))
            call("PUT", "/organizations/access/members/" + user["id"],
                 json=dict(accessRoleId=role["id"]))

        assign("inventory.view")
        url = base + "/inventory/skus"
        assert staff.get(url, timeout=10).json() == [
            dict(id=loc["skuId"], code="MUG", unit="each", product={"name": "Travel mug"})]
        stock = staff.get(base + "/inventory/stock", params=loc, timeout=10).json()
        assert stock == call("GET", "/inventory/stock", params=loc)
        assert stock["onHand"] == 9
        assert staff.get(url, headers={"X-Organization": other["id"]}, timeout=10).status_code == 403
        assert staff.get(base + "/catalog/skus", timeout=10).status_code == 403
        assert staff.post(base + "/catalog/skus", json=dict(code="X", name="X"), timeout=10).status_code == 403
        assign("catalog.view")
        assert staff.get(url, timeout=10).status_code == 403


def test_signature_before_connection_lock(workspace):
    if os.getenv("PQERP_TEST_LOCKS") != "1":
        pytest.skip("Set PQERP_TEST_LOCKS=1 and configure psql for the isolated API database")
    call, _, _ = workspace
    start = "2026-11-29T00:00:00Z"
    c = call("POST", "/sales/intake", json=dict(name=uuid4().hex, kind="Custom", cutover=start))
    url = os.environ["PQERP_TEST_URL"].rstrip("/") + "/api/webhooks/v1/orders/" + c["id"]
    body = json.dumps(dict(
        version="1", orderId="42", createdAt=start, customer="buyer", currency="INR",
        state="open", paid=True, basis="Exclusive", shipping="0", discount="0", tax="0",
        total="1", lines=[dict(id="1", sku="MUG", location="Main", unit="each",
                               quantity=1, price="1")])).encode()

    def send(key):
        signature = base64.b64encode(hmac.digest(key.encode(), body, "sha256")).decode()
        return requests.post(url, data=body, timeout=20, headers={
            "Content-Type": "application/json", "X-PQERP-Signature": signature})

    # Closing stdin rolls back on failure.
    with ThreadPoolExecutor(1) as pool:
        with subprocess.Popen(
            ["psql", "-XqAtw", "-v", "ON_ERROR_STOP=1", "-v", "cid=" + c["id"]],
            env=dict(os.environ, PGCONNECT_TIMEOUT="5"),
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True,
        ) as db:
            def scalar(sql):
                print(sql, file=db.stdin, flush=True)
                result = db.stdout.readline()
                assert result, "psql exited before returning a result"
                return result.strip()

            assert scalar("""BEGIN;
                SET LOCAL statement_timeout = '5s';
                SELECT count(*) FROM (SELECT id FROM "CommerceConnection"
                    WHERE id = :'cid' FOR UPDATE) AS held;""") == "1", "Check test database"
            assert send("invalid").status_code == 401
            current = next(v for v in call("GET", "/sales/intake") if v["id"] == c["id"])
            assert current["orders"] == []
            valid = pool.submit(send, c["credential"])
            deadline = time.monotonic() + 8
            while scalar("""SELECT EXISTS (SELECT FROM pg_stat_activity
                WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid)));""") != "t":
                assert time.monotonic() < deadline, "Valid delivery never waited for the row"
                time.sleep(0.05)
            assert not valid.done()
        assert valid.result().status_code == 202
    connection = next(v for v in call("GET", "/sales/intake") if v["id"] == c["id"])
    assert [order["external"] for order in connection["orders"]] == ["42"]
