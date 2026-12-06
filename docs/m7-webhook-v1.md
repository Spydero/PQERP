# Order-created webhook v1

The sender contract is unchanged. The receiver now rejects invalid signatures before acquiring the connection write lock. A pause or key rotation committed while a delivery waits is enforced before any write. [M10 checks](m10-inventory-and-webhooks.md#acceptance-record)

For WooCommerce’s built-in webhook editor, select **WooCommerce** in PQERP and follow the [direct setup](../screenshots/README.md#connecting-woocommerce-directly). WooCommerce signs its own JSON using the connection credential in its Secret field. The contract below applies to Custom connections.

Send JSON with HTTPS POST to `/api/webhooks/v1/orders/{connectionId}`. Create a Custom connection in Sales → Commerce intake and copy its credential once. Compute Base64(HMAC-SHA256(key = UTF-8 credential, message = exact HTTP body bytes)) in the `X-PQERP-Signature` header. The receiver derives the organisation and store from the connection. Keep a separate credential per sender. Rotation retires the prior key immediately.

```json
{"version":"1","orderId":"42","createdAt":"2026-11-29T00:00:00Z","customer":"buyer-7","currency":"INR","state":"open","paid":false,"basis":"Exclusive","shipping":"0","discount":"0","tax":"0","total":"350","lines":[{"id":"19","sku":"MUG","location":"Main","unit":"each","quantity":2,"price":"175"}]}
```

Use stable string IDs from the source. Preserve the original creation instant with an explicit offset and up to millisecond precision. Missing or ambiguous time enters review. Represent money as nonnegative decimal strings. Price is per unit before discount. Include shipping, total discount, total tax and the final payable total. Use open, changed, fulfilled or cancelled for state. Include every line. The current pilot accepts one location, zero tax, shipping and discount, matching currency, mapped units and billing-representable totals. Review holds the whole order. A paid flag is evidence only.

Set the sender credential privately in `PQERP_SENDER_KEY` and run:

```sh
python3 examples/send-order.py https://erp.example/api/webhooks/v1/orders/CONNECTION_ID order.json
```

HTTP 202 returns a durable receipt ID. Processing continues asynchronously. Retry a timeout, 429 or 5xx with backoff using the same original IDs and contents. A 401 requires correcting the signature, 403 requires checking connection status, and 422 identifies an invalid envelope. Repeated receipts can append history. The draft and its lines are created once. An earlier open order stays in individual reconciliation, including on replay.

An authenticated operator with Sales view can list accepted IDs and outcomes using GET `/api/sales/intake` with the session cookie and X-Organization header. Compare each connection's external IDs to the sender's order list. Submit a missing v1 order through the signed endpoint or paste it into Recover missed orders. Inspect the resulting order, record reconciliation evidence and replay after correcting mappings. Linked drafts retain the source identity. Source discrepancies remain held and require individual disposition.
