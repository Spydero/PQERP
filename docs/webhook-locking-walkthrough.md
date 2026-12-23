# Why PQERP checks webhook signatures twice

A store sends a signed order while another request holds the database lock for that store. Should an invalid signature have to wait?

In the earlier implementation it did. The handler opened a transaction, took a PostgreSQL row lock and then checked the signature. In a local reproduction, a deliberately held lock put an invalid delivery ahead of a valid one. The experiment demonstrated contention. It did not establish an outage or lost orders.

## Reject early and check again before writing

1. The [webhook model](../apps/api/src/modules/commerce/models/webhooks.ts) reads the connection and checks the delivery before requesting an exclusive row lock. A bad signature can fail here.
2. An authenticated order still needs the [connection lock](../apps/api/src/modules/commerce/models/intake.ts). Two writes for the same store may have to wait for each other.
3. The handler checks the current connection again under the lock. A key may have changed or the connection may have been paused since the first read. An earlier successful check alone cannot authorize the write.

This costs an initial read. It keeps invalid deliveries out of the write queue while preserving serialization for accepted orders.

## How the regression test earns a passing result

The [lock fixture](../tests/fixtures/webhook-locks.ts) deliberately holds a row lock. An invalid delivery must fail while the lock is still held. For changes such as key rotation, the fixture observes a waiting PostgreSQL session before allowing the change to commit. This gives the test control over which request reaches the database first.

There was also a failure in the test setup. A nested Node test process inherited a runner marker and could exit successfully without running the commerce fixtures. The [wrapper](../tests/commerce.integration.ts) now clears that marker and checks the TAP output for both expected cases. With that correction, the earlier handler timed out in the locked-row test.

The [verification record](m10-inventory-and-webhooks.md#acceptance-record) includes the tested revisions, local results and limitations. Valid writes can still queue, and the experiment does not predict production throughput.
