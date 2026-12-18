# M11 · A count below reservations blocks the entire planning report

**Fixed locally 18 December 2026 · High priority suggested** · 16 December 2026 · [Review and test environment](../2026-12-16-replenishment.md)

## Reproduction on `95b870c`

1. Start with two SKUs in one warehouse. Post seven opening units for one SKU and confirm a sale reserving all seven.
2. Request `GET /api/inventory/reports/replenishment`. Both rows load.
3. Preview and post a physical count of six on a later date. Stock shows six on hand, seven reserved and −1 available.
4. Request the report again. The API returns HTTP 500 with “Request failed.” The unrelated SKU also disappears from the result.
5. In the test fixture, posting a one-unit adjustment on a later open date restored availability to zero and both rows loaded again.

## Cause and expected behaviour

[The availability calculation](https://github.com/Spydero/PQERP/blob/95b870cc8bd84afc9fe62864c1c717e7e53b316a/apps/api/src/modules/replenishment/models/position.ts#L63) applies a nonnegative quantity check to the result of subtracting held and reserved units. The server logged `RangeError: Inconsistent replenishment quantities`. A physical count can legitimately reveal a shortage against reservations.

## Checks for the fix

- [x] Keep validation of source quantities. Allow a signed available balance and retain the existing reservations.
- [x] With no other demand or incoming supply, return HTTP 200, −1 available, a planning balance of −1 and an immediate shortage of one. Under a demand policy, suggest one unit.
- [x] Verify unrelated SKUs remain visible and zero and positive availability still work. Keep existing stock posting protections.

Reproduced on `5c2c549` and verified on `a199b17`. [Verification and release limits](../../m11-replenishment-and-procurement-planning.md#verification-and-release-record)
