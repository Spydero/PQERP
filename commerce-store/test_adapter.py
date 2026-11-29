import base64
import hashlib
import hmac
import unittest
from adapter import signature, translate


class AdapterTest(unittest.TestCase):
    def test_exact_bytes_and_separate_keys(self):
        raw=b'{"id":42}\n'
        self.assertEqual(signature("woo",raw),base64.b64encode(hmac.new(b"woo",raw,hashlib.sha256).digest()).decode())
        self.assertNotEqual(signature("woo",raw),signature("pqerp",raw))

    def test_original_creation_and_commercial_evidence(self):
        order=dict(id=42,customer_id=7,status="processing",currency="INR",date_created_gmt="2026-11-29T00:00:00",
                   date_modified_gmt="2026-11-30T00:00:00",shipping_total="12",discount_total="5",total_tax="2",total="359",
                   line_items=[dict(id=19,sku="MUG",quantity=2,subtotal="350")])
        result=translate(order,{"MUG":"MUG-BLUE"},"Main")
        self.assertEqual(result["createdAt"],"2026-11-29T00:00:00Z")
        self.assertEqual(result["lines"],[dict(id="19",sku="MUG-BLUE",location="Main",unit="each",quantity=2,price="175")])
        self.assertEqual((result["shipping"],result["discount"],result["total"],result["tax"]),("12","5","359","2"))
        self.assertEqual(translate(order|{"fee_lines":[{"total":"1"}]},{},"Main")["state"],"changed")
