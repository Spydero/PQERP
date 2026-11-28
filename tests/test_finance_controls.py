"""Staffed controls and role revocation on an isolated PQERP organisation."""
import os
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4
import requests

from staff import create_operator
from test_receipt_audit import workspace


def test_staffed_transfer_review_and_independent_match(workspace):
    call, _, loc = workspace
    org = next(m["organization"] for m in call("GET", "/organizations")
               if any(w["id"] == loc["warehouseId"] for w in m["organization"]["warehouses"]))
    base = os.environ["PQERP_TEST_URL"] + "/api"
    docs = "/finance/documents"
    with requests.Session() as staff:
        user = create_operator(call, staff, base)
        staff.headers["X-Organization"] = org["id"]
        def worker(method, path, expected=200, **kwargs):
            response = staff.request(method, base + path, **kwargs)
            assert response.status_code == expected, response.text
            return response.json()
        policy = {"allowSoleOwner":True, "transferReviewAmount":"100"}
        worker("PUT", "/organizations/access/policy", 403, json=policy)
        call("PUT", "/organizations/access/policy", json=policy)
        call("POST", "/organizations/access/roles", expected=422,
             json={"name":"Admin copy","rights":["organizations.assignRoles"],"revision":0})
        rights = ["finance.view","finance.draft","finance.reconcile"]
        role = call("POST","/organizations/access/roles",json={"name":"Bookkeeper","rights":rights,"revision":0})
        member = "/organizations/access/members/" + user["id"]
        call("PUT", member, json={"accessRoleId":role["id"]})
        worker("GET","/inventory/receipts",403)
        worker("GET","/finance/documents")
        worker("GET","/organizations/access",403)
        call("POST","/organizations/access/roles",json={"id":role["id"],"revision":1,"rights":rights,"name":"Cash reviewer"})
        payload = {"kind":"Transfer","account":"Cash","amount":"200","effective":"2020-04-10","reference":"REVIEW","requestId":str(uuid4())}
        draft = worker("POST",docs,json=payload)
        path = docs+"/"+draft["id"]
        def token(d):
            return {"fingerprint":d["fingerprint"]}
        worker("POST",path+"/post",403,json=token(draft))
        call("POST",path+"/post",expected=409,json=token(draft))
        call("POST",path+"/review",json=token(draft)|{"decision":"Rejected","reason":"Wrong amount"})
        call("POST",path+"/review",expected=409,json=token(draft)|{"decision":"Approved"})
        assert not call("GET",path)["entries"]
        revised = worker("PUT",path,json=payload|{"amount":"250","expectedFingerprint":draft["fingerprint"]})
        call("POST",path+"/review",expected=409,json=token(draft)|{"decision":"Approved"})
        call("POST",path+"/review",json=token(revised)|{"decision":"Approved"})
        restored=worker("PUT",path,json=payload|{"expectedFingerprint":revised["fingerprint"]})
        assert restored["fingerprint"] != draft["fingerprint"]
        call("POST",path+"/post",expected=409,json=token(restored))
        revised=worker("PUT",path,json=payload|{"amount":"250","expectedFingerprint":restored["fingerprint"]})
        call("POST",path+"/review",json=token(revised)|{"decision":"Approved"})
        with ThreadPoolExecutor(2) as pool:
            results=list(pool.map(lambda _:call("POST",path+"/post",json=token(revised)),range(2)))
        assert results[0]==results[1] and len(results[0]["entries"])==2
        before=call("GET","/finance/flow")
        match={"statementRef":"TEST statement line 1","cashRef":"TEST deposit slip 1","amount":"250","revision":0}
        other = call("POST","/organizations",json={"name":"Other", "warehouse":"Main","currency":"INR","timezone":"Asia/Kolkata"})
        call("POST",path+"/reconcile",headers={"X-Organization":other["id"]},expected=404,json=match)
        worker("POST",path+"/reconcile",409,json=match|{"amount":"249"})
        assert any(e["action"]=="finance.evidence.discrepancy" for e in call("GET",path)["events"])
        record=worker("POST",path+"/reconcile",json=match)
        assert worker("POST",path+"/reconcile",json=match)==record
        worker("POST",path+"/reconcile",409,json=match|{"cashRef":"Changed","revision":1})
        worker("POST",path+"/reconcile",json=match|{"cashRef":"Corrected slip","revision":1,"reason":"Slip number corrected"})
        assert call("GET","/finance/flow")==before
        assert len([e for e in call("GET",path)["events"] if e["action"]=="finance.evidence.matched"])==2
        call("PUT",member,json={"role":"Operator"})
        worker("POST",path+"/reconcile",403,json=match)
        # A newly promoted admin cannot approve a draft they prepared while an operator.
        original=worker("POST",docs,json=payload|{"reference":"REVIEW-2","requestId":str(uuid4())})
        second=docs+"/"+original["id"]
        call("PUT",member,json={"role":"Admin"})
        from test_finance import setup
        setup(call)
        settings=call("GET","/finance/setup")["profile"]["jurisdiction"]
        worker("PUT","/finance/setup",403,json=settings|{"mode":"Live GST"})
        worker("POST",second+"/review",403,json=token(original)|{"decision":"Approved"})
        third=call("POST",docs,json=payload|{"reference":"REVIEW-3","requestId":str(uuid4())})
        third_path=docs+"/"+third["id"]
        worker("POST",third_path+"/review",json=token(third)|{"decision":"Approved"})
        call("PUT",member,json={"role":"Operator"})
        call("POST",third_path+"/post",expected=409,json=token(third))
