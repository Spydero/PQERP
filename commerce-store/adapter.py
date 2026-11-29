"""Standalone WooCommerce to PQERP v1 adapter. Uses only the Python standard library."""
import base64
from contextlib import contextmanager
from decimal import Decimal
import hashlib
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import sqlite3
import ssl
import sys
import threading
import time
import urllib.error
import urllib.request
from urllib.parse import urlsplit


def signature(key, body):
    return base64.b64encode(hmac.digest(key.encode(), body, "sha256")).decode()


def translate(order, sku_map, warehouse):
    state = {"completed":"fulfilled","cancelled":"cancelled","refunded":"cancelled",
             "processing":"open","pending":"open","on-hold":"open"}.get(order["status"], "changed")
    if order.get("fee_lines") or order.get("refunds"):
        state = "changed"
    lines = []
    for line in order["line_items"]:
        quantity = line["quantity"]
        if not isinstance(quantity, int) or quantity < 1:
            raise ValueError("Unsupported quantity.")
        price = Decimal(line["subtotal"]) / quantity
        if price.as_tuple().exponent < -12:
            state = "changed"
            price = price.quantize(Decimal("0.000000000001"))
        lines.append(dict(id=str(line["id"]), sku=sku_map.get(line["sku"], line["sku"]),
                          location=warehouse, unit="each", quantity=quantity, price=format(price, "f")))
    created = order.get("date_created_gmt")
    return dict(version="1", orderId=str(order["id"]), createdAt=(created+"Z") if created else None,
                customer="woo-"+str(order["customer_id"]) if order["customer_id"] else "",
                currency=order["currency"], state=state, paid=bool(order.get("date_paid_gmt")),
                basis="Exclusive", shipping=order["shipping_total"], tax=order["total_tax"],
                discount=order["discount_total"], total=order["total"], lines=lines)


@contextmanager
def database():
    db = sqlite3.connect(os.environ.get("OUTBOX","/data/deliveries.sqlite"),timeout=10)
    try:
        with db:
            yield db
    finally:
        db.close()


def initialize():
    with database() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS delivery
          (id INTEGER PRIMARY KEY, external TEXT NOT NULL, endpoint TEXT NOT NULL, body BLOB NOT NULL,
           attempts INTEGER DEFAULT 0, retry INTEGER DEFAULT 0, status TEXT DEFAULT 'pending', receipt TEXT)""")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def deliver():
    with database() as db:
        row = db.execute("SELECT id,endpoint,body,attempts FROM delivery WHERE status='pending' AND retry<=? ORDER BY id LIMIT 1",(time.time(),)).fetchone()
    if not row:
        return False
    ident,endpoint,body,attempts = row
    if endpoint != os.environ["PQERP_ENDPOINT"] or urlsplit(endpoint).scheme != "https":
        status,receipt = "review",None
    else:
        request=urllib.request.Request(endpoint, data=body, headers={
            "Content-Type":"application/json","X-PQERP-Signature":signature(os.environ["PQERP_SENDER_KEY"],body)})
        tls=ssl.create_default_context(cafile=os.environ.get("PQERP_CA_FILE") or None)
        opener=urllib.request.build_opener(NoRedirect(),urllib.request.HTTPSHandler(context=tls))
        try:
            with opener.open(request,timeout=10) as response:
                receipt=json.load(response)["receipt"]
                if response.status!=202 or not isinstance(receipt,str):
                    raise ValueError("Missing receipt")
                status="accepted"
        except urllib.error.HTTPError as error:
            status="pending" if error.code>=500 or error.code==429 else "review"
            receipt="HTTP "+str(error.code)
        except (OSError,ValueError,KeyError):
            status,receipt="pending","Endpoint unavailable"
    with database() as db:
        db.execute("UPDATE delivery SET attempts=attempts+1,retry=?,status=?,receipt=? WHERE id=?",
                   (time.time()+min(300,2**min(attempts+1,9)),status,receipt,ident))
    return True


class Receiver(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path!="/woocommerce":
            return self.error(404)
        length=int(self.headers.get("Content-Length","0"))
        if not 0 < length <= 2_000_000:
            return self.error(413)
        raw=self.rfile.read(length)
        # WooCommerce sends an unsigned activation ping with no order data.
        if self.headers.get_content_type()=="application/x-www-form-urlencoded" and raw.startswith(b"webhook_id="):
            return self.error(200)
        if not hmac.compare_digest(signature(os.environ["WOO_WEBHOOK_SECRET"],raw),self.headers.get("X-WC-Webhook-Signature","")):
            return self.error(401)
        if self.headers.get("X-WC-Webhook-Topic")!="order.created":
            return self.error(422)
        try:
            payload=translate(json.loads(raw),json.loads(os.environ.get("SKU_MAP","{}")),os.environ["WAREHOUSE_REF"])
            body=json.dumps(payload,separators=(",",":")).encode()
            with database() as db:
                db.execute("INSERT INTO delivery(external,endpoint,body) VALUES(?,?,?)",(payload["orderId"],os.environ["PQERP_ENDPOINT"],body))
        except (KeyError,ValueError,ArithmeticError,TypeError):
            return self.error(422)
        self.error(202)

    def error(self,status):
        self.send_response(status); self.end_headers()


def worker():
    while True:
        if not deliver():
            time.sleep(1)


if __name__=="__main__":
    if sys.argv[1:]==["contract"]:
        print(json.dumps(translate(json.load(sys.stdin),json.loads(os.environ.get("SKU_MAP","{}")),os.environ["WAREHOUSE_REF"])))
        sys.exit(0)
    initialize()
    if sys.argv[1:]==["status"]:
        with database() as db:
            for row in db.execute("SELECT external,attempts,status,receipt FROM delivery ORDER BY id"):
                print(*row,sep="\t")
    else:
        if not os.environ.get("WOO_WEBHOOK_SECRET") or not os.environ.get("PQERP_SENDER_KEY") or urlsplit(os.environ["PQERP_ENDPOINT"]).scheme!="https":
            sys.exit("Set both credentials and the HTTPS endpoint.")
        threading.Thread(target=worker,daemon=True).start()
        ThreadingHTTPServer(("0.0.0.0",8090),Receiver).serve_forever()
