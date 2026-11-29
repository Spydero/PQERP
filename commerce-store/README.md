# Fieldstone Supply test store

Open the [storefront](http://localhost:8187/shop/), [My Account](http://localhost:8187/my-account/) or [WooCommerce admin](http://localhost:8187/wp-admin/). The merchant login is `merchant`. Read `STORE_ADMIN_PASSWORD` in the private, generated `commerce-store/.env` file. Customers can register with their own test email and password.

## Run the store

From the repository root, with Docker Compose running:

```sh
cd commerce-store
./store start
./store seed
./store orders
./store stop
```

Start installs WordPress 6.9.4, WooCommerce 10.5.3 and MariaDB 11.4.5 in a separate Compose project. It checks the plugin download against its SHA-256 digest. Seeding updates products by SKU. MUG is ₹175, NOTE is ₹90 and BAG is ₹250. The database and WordPress files persist in named volumes. Keep the generated environment file with those volumes. Start and stop preserve orders. The storefront works with the adapter and ERP offline. [WordPress releases](https://wordpress.org/download/releases/) · [WooCommerce releases](https://developer.woocommerce.com/releases/)

Register in My Account, sign out, sign back in, open Stoneware mug, set quantity to two and add to cart. Proceed to checkout with a fictional Indian address and cash on delivery. My Account → Orders and WooCommerce → Orders should both show the same order number, two mugs and ₹350.

For the automated standalone checks, install the repository's Playwright dependency and Chromium, start the store and run:

```sh
python3 -m unittest -v test_adapter
node --env-file=.env checkout.mjs
```

The browser check creates a fictional account and a real local order. Cropped screenshots and the latest order ID go into ignored `.local/`. The saved shopper session supports `node --env-file=.env checkout.mjs --repeat`.

## Connect the adapter

1. In PQERP, create a **Custom** connection in Sales → Commerce intake. Record its cutover with offset. Put its full HTTPS URL in `PQERP_ENDPOINT` and its signing credential in `PQERP_SENDER_KEY` in the store's private environment file. The store generated a separate `WOO_WEBHOOK_SECRET` during initial setup.
2. Set `WAREHOUSE_REF` and `SKU_MAP` there. For example, `SKU_MAP={"MUG":"BLUE-MUG"}` translates MUG to BLUE-MUG. In PQERP map that SKU, the warehouse reference, and each stable Woo customer reference (`woo-<customer ID>`) to their native records. The last column of `./store orders` shows the customer reference.
3. Start the adapter and enable WooCommerce’s native order-created subscription:

```sh
docker compose --profile integration up -d adapter
./store hook
./store status
```

The adapter verifies Base64 HMAC-SHA256 over the original WooCommerce body and commits the translated order to its own SQLite outbox. It signs the exact outgoing body with this store's PQERP credential. Prices come from Woo line subtotals, IDs from the order and its lines, and creation time from `date_created_gmt`. Network errors, HTTP 429 and server failures retry with backoff. A 202 records the PQERP receipt. Other failures enter review. Change credentials in the private file, recreate the adapter, then replay the source order. Use a new connection and reconcile explicitly before switching stores. [PQERP public contract v1](../docs/m7-webhook-v1.md)

## Reconcile and replay

Run `./store orders` to enumerate WooCommerce’s own records and `./store status` for adapter delivery attempts and PQERP receipt IDs. In PQERP choose the matching source connection and compare its **Received orders** with the Woo IDs. For a missing order:

```sh
./store export 42
./store replay 42
```

Export produces the v1 payload for an authorised operator to paste into **Recover missed orders** in PQERP. Replay sends WooCommerce’s native signed delivery again. Either path preserves the original order and line IDs. Open the linked Sales order and check the quantities and source lines. Use **Record disposition** for earlier commitments or discrepancies. Use `./store unhook` to pause the native subscription and `./store hook` to resume. A 202 confirms durable receipt. Inspect the PQERP queue for the processing result.

WooCommerce reaches `http://adapter:8090/woocommerce` on the private Compose network. The adapter reaches the URL in `PQERP_ENDPOINT`. Inside either container, localhost refers to that container. For the repository's isolated API listening on host port 4127, run `./local-tls`, set the endpoint to `https://pqerp-test/api/webhooks/v1/orders/CONNECTION_ID`, set `PQERP_CA_FILE=/trust/cert.pem` and recreate the adapter. The adapter verifies the bridge’s local certificate. The bridge forwards only the public webhook path. For a normal HTTPS endpoint, leave the CA setting empty. Inspect `docker compose logs adapter` and WooCommerce → Status → Logs for reachability. Keep raw WooCommerce logs private.

See the [M7 acceptance record](../docs/m7-acceptance.md) for observed results and screenshots.
