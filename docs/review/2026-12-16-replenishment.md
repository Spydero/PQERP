# M11 replenishment review · 16 December 2026

| Finding | Suggested priority | Resolution on 18 December 2026 |
|---|---|---|
| [A count below reservations blocks the entire planning report](findings/m11-reservation-shortage.md) | High | **Fixed locally.** Six units on hand against seven reserved now show a one-unit shortage. The demand policy suggests one unit. |
| [Missing suppliers cause server errors in two settings forms](findings/m11-missing-supplier.md) | Medium | **Fixed locally.** Both forms return 404 for missing or out-of-scope suppliers and SKUs. Rejected edits leave settings and history unchanged. |

Both findings were reproduced through authenticated API requests on an isolated copy of [revision 95b870c](https://github.com/Spydero/PQERP/tree/95b870cc8bd84afc9fe62864c1c717e7e53b316a). The local checkout at `086e921` predates [M11](https://github.com/Spydero/PQERP/blob/95b870cc8bd84afc9fe62864c1c717e7e53b316a/docs/m11-replenishment-and-procurement-planning.md).

Tests used Node 24.22.2, a disposable PostgreSQL database, restricted API grants and synthetic data. The production build and type checks passed, along with 35 unit and database tests, 81 API tests and 30 browser tests. Additional API checks exposed both failures.

## Fix verification · 18 December 2026

Both failures were reproduced again on `5c2c549`. The build, type checks and all 150 automated tests passed on `a199b17` (36 Node, 84 API and 30 Chromium). The [calculation tests](../../tests/replenishment.test.ts) cover shortages with incoming supply. The [API tests](../../tests/test_replenishment.py) cover physical counts, supplier edits and organisation isolation. [Verification and release limits](../m11-replenishment-and-procurement-planning.md#verification-and-release-record)
