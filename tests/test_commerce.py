import base64
import hashlib
import hmac
import json
import os
import time
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4
import requests
from test_receipt_audit import workspace
from staff import create_operator

T = "2026-11-29T00:00:00Z"


def test_custom_sender_cutover_mapping_replay_and_stock(workspace):
    call, _, loc = workspace
    org = call("GET", "/organizations")[0]["organization"]
    customer = call("POST", "/sales/customers", json={"name":"M7 fictional buyer"})
    def connect():
        return call("POST","/sales/intake",json=dict(name=uuid4().hex,kind="Custom",cutover=T))
    c = connect()
    base = "/sales/intake/"+c["id"]
    def map_ref(kind, external, target):
        call("POST",base+"/mapping",json=dict(kind=kind,external=external,target=target))
    map_ref("Customer","buyer",customer["id"])
    map_ref("Warehouse","Main",loc["warehouseId"])
    line = dict(id="line-1",sku="mug",location="Main",unit="each",quantity=5,price="175")
    order = dict(version="1",orderId="42",createdAt=T,customer="buyer",currency="INR",state="open",paid=True,
                 basis="Exclusive",shipping="0",discount="0",tax="0",total="875",lines=[line])
    def send(payload, connection=c, key=None):
        data=json.dumps(payload).encode()
        sig=hmac.new((key or connection["credential"]).encode(),data,hashlib.sha256).digest()
        return requests.post(os.environ["PQERP_TEST_URL"]+"/api/webhooks/v1/orders/"+connection["id"],data=data,
                             headers={"Content-Type":"application/json","X-PQERP-Signature":base64.b64encode(sig).decode()},timeout=10)
    def result(external,status):
        for _ in range(120):
            orders=next(v["orders"] for v in call("GET","/sales/intake") if v["id"]==c["id"])
            row=next((r for r in orders if r["external"]==external),None)
            if row and row["status"]==status: return row
            time.sleep(.1)
        raise AssertionError((external,row))
    def replay(row):
        call("POST",base+"/orders/"+row["id"]+"/action",json={"action":"replay"})
    assert send(order,key="invalid").status_code==401
    assert send(order,connect(),key=c["credential"]).status_code==401
    assert not call("GET","/sales/orders")
    with ThreadPoolExecutor(2) as pool:
        assert all(r.status_code==202 for r in pool.map(send,[order,order]))
    missing=result("42","Review")
    assert "SKU" in missing["reason"] and not missing["draftId"]
    map_ref("SKU","mug",loc["skuId"])
    call("POST","/inventory/entries",json=loc|dict(kind="OPENING",quantity=7,unitCost="100",effective="2020-04-01",reason="Opening",requestId=str(uuid4())))
    replay(missing)
    row=result("42","Imported")
    path="/sales/orders/"+row["draftId"]
    initial=call("GET",path)
    assert (initial["customerId"],initial["warehouseId"],initial["currency"])==(customer["id"],loc["warehouseId"],"INR")
    actual=initial["lines"]
    assert [(l["skuId"],l["unit"],l["externalLineId"],l["ordered"],l["price"],l["reserved"],l["shipped"]) for l in actual]==[(loc["skuId"],"each","line-1",5,"175",0,0)]
    def balance():
        v=call("GET","/inventory/stock",params=loc)
        return v["onHand"],v["reserved"],v["available"]
    assert balance()==(7,0,7)
    second=connect()
    assert send(order,second).status_code==202
    assert send(order|dict(orderId="before",createdAt="2026-11-28T23:59:59.999Z")).status_code==202
    earlier=result("before","Review")
    replay(earlier)
    assert "Before cutover" in result("before","Review")["reason"]
    for name,change in [
        ("unknown-time",dict(createdAt=None)),("ambiguous-time",dict(createdAt="2026-11-29")),
        ("shipping",dict(shipping="1",discount="2")),("tax",dict(tax="5")),("rounding",dict(total="875.01")),
        ("currency",dict(currency="USD")),("customer",dict(customer="unknown")),("location",dict(lines=[line|dict(location="")])),
        ("split",dict(lines=[line,line|dict(id="2",location="Other")],total="1750"))]:
        assert send(order|dict(orderId=name)|change).status_code==202
        assert result(name,"Review")["draftId"] is None
    inactive=call("POST","/organizations/warehouses",json={"name":"Inactive depot"})["id"]
    map_ref("Warehouse","Depot",inactive)
    call("PUT","/organizations/warehouses/"+inactive+"/status",json={"active":False})
    assert send(order|dict(orderId="inactive",lines=[line|dict(location="Depot")])).status_code==202
    assert "Reactivate" in result("inactive","Review")["reason"]
    recovered=order|dict(orderId="after",createdAt="2026-11-29T00:00:00.001Z")
    call("POST",base+"/recover",json=recovered)
    before=result("after","Imported")
    with ThreadPoolExecutor(2) as pool:
        delivery=pool.submit(send,recovered);again=pool.submit(replay,before)
        assert delivery.result().status_code==202
        again.result()
    assert result("after","Imported")["draftId"]==before["draftId"]
    call("POST",path+"/confirm",json={"revision":1})
    assert balance()==(7,5,2)
    assert send(order|dict(state="cancelled")).status_code==202
    assert send(order).status_code==202
    assert result("42","Review")["conflict"]
    call("POST",path+"/shipments",expected=409,json=dict(requestId=str(uuid4()),effective="2020-04-02",lines=[dict(lineId=actual[0]["id"],quantity=1)]))
    assert balance()==(7,5,2)
    assert call("GET",path)["shipments"]==[] and call("GET",path)["invoices"]==[]
    with requests.Session() as operator:
        api=os.environ["PQERP_TEST_URL"]+"/api"
        create_operator(call,operator,api)
        operator.headers["X-Organization"]=org["id"]
        assert operator.post(api+base+"/orders/"+before["id"]+"/action",json={"action":"replay"}).status_code==200
        assert operator.post(api+base+"/settings",json={"action":"rotate"}).status_code==403
        secondpath="/sales/orders/"+before["draftId"]
        assert operator.post(api+secondpath+"/confirm",json={"revision":1}).status_code==403
        result("after","Imported")
        confirmed=call("POST",secondpath+"/confirm",json={"revision":1})
        shipped=operator.post(api+secondpath+"/shipments",json=dict(requestId=str(uuid4()),effective="2026-11-29",
            lines=[dict(lineId=confirmed["lines"][0]["id"],quantity=2)]))
        assert shipped.status_code==200,shipped.text
        assert balance()==(5,5,0)
    rotated=call("POST",base+"/settings",json=dict(action="rotate"))
    assert send(order).status_code==401 and send(order,key=rotated["credential"]).status_code==202
    other=call("POST","/organizations",json=dict(name="Other intake",warehouse="Other",timezone="UTC",currency="INR"))
    assert call("GET","/sales/intake",headers={"X-Organization":other["id"]})==[]
    other_headers={"X-Organization":other["id"]}
    foreign=call("POST","/sales/intake",headers=other_headers,json=dict(name="Foreign sender",kind="Custom",cutover=T))
    assert send(order,foreign,key=rotated["credential"]).status_code==401
    assert call("GET","/sales/orders",headers=other_headers)==[]
    call("POST",base+"/recover",headers=other_headers,expected=404,json=order)


def test_native_woocommerce_delivery(workspace):
    call, _, loc = workspace
    c = call("POST", "/sales/intake", json=dict(name="Native Woo test", kind="WooCommerce", cutover=T, defaultWarehouseId=loc["warehouseId"]))
    path = "/sales/intake/" + c["id"]
    endpoint = os.environ["PQERP_TEST_URL"] + "/api/webhooks/v1/orders/" + c["id"]
    def queue():
        return next(v for v in call("GET", "/sales/intake") if v["id"] == c["id"])
    assert queue()["webhookUrl"].endswith("/api/webhooks/v1/orders/" + c["id"])
    assert requests.post(endpoint, data={"webhook_id":"123"}, timeout=10).status_code == 200
    order = dict(id=42, customer_id=7, status="processing", currency="INR", date_created_gmt=T[:-1],
                 shipping_total="0.00", discount_total="0", total_tax="0", total="350.00",
                 line_items=[dict(id=19, sku="MUG", quantity=2, subtotal="350.00")])
    def send(payload, key, topic="order.created"):
        raw = json.dumps(payload).encode()
        sig = base64.b64encode(hmac.digest(key.encode(), raw, "sha256")).decode()
        return requests.post(endpoint, data=raw, headers={"Content-Type":"application/json",
            "X-WC-Webhook-Topic":topic, "X-WC-Webhook-Signature":sig}, timeout=10)
    assert send(order, "wrong").status_code == 401
    assert send(order, c["credential"], "product.created").status_code == 422
    assert queue()["orders"] == []
    assert queue()["mappings"] == []
    order["billing"] = {"first_name":"Fictional", "last_name":"Buyer"}
    receipt = send(order, c["credential"]).json()["receipt"]
    assert send(order, c["credential"]).json()["receipt"] == receipt
    assert send(order | dict(id=43, date_created_gmt="2026-11-28T23:59:59"), c["credential"]).status_code == 202
    for _ in range(120):
        rows = {r["external"]:r for r in queue()["orders"]}
        if rows.get("42", {}).get("status") == "Imported" and rows.get("43", {}).get("status") == "Review":
            break
        time.sleep(.1)
    assert "Before cutover" in rows["43"]["reason"]
    draft = call("GET", "/sales/orders/"+rows["42"]["draftId"])
    assert [(l["externalLineId"], l["ordered"], l["reserved"], l["shipped"], l["price"]) for l in draft["lines"]] == [("19",2,0,0,"175")]
    owned = [o for o in call("GET","/sales/orders") if (o.get("source") or {}).get("connection", {}).get("name") == "Native Woo test"]
    assert [o["id"] for o in owned] == [draft["id"]]
    assert draft["customer"]["name"] == "Fictional Buyer"
    assert draft["warehouseId"] == loc["warehouseId"]
    assert draft["lines"][0]["sku"]["code"] == "MUG"
    unknown = order | dict(id=44, line_items=[order["line_items"][0] | dict(sku="STORE-MUG")])
    assert send(unknown, c["credential"]).status_code == 202
    def wait_order(external, status):
        for _ in range(60):
            row = next((r for r in queue()["orders"] if r["external"] == external), None)
            if row and row["status"] == status:
                return row
            time.sleep(.1)
        raise AssertionError((external, status))
    assert not wait_order("44", "Review")["draftId"]
    call("POST",path+"/mapping",json=dict(kind="SKU",external="STORE-MUG",target=draft["lines"][0]["sku"]["id"]))
    linked = wait_order("44", "Imported")
    assert call("GET","/sales/orders/"+linked["draftId"])["customerId"] == draft["customerId"]
    guest = order | dict(id=45, customer_id=0)
    recovered = call("POST",path+"/recover",json=guest)
    guest_draft = wait_order("45", "Imported")["draftId"]
    assert send(guest,c["credential"]).json()["receipt"] == recovered["receipt"]
    assert wait_order("45", "Imported")["draftId"] == guest_draft
    assert call("GET","/sales/orders/"+guest_draft)["customerId"] != draft["customerId"]
