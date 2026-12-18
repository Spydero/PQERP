# M11 replenishment review · 16 December 2026

| Finding | Suggested priority |
|---|---|
| [A count below reservations blocks the entire planning report](findings/m11-reservation-shortage.md) | High |
| [Missing suppliers cause server errors in two settings forms](findings/m11-missing-supplier.md) | Medium |

Both findings were reproduced through authenticated API requests on an isolated copy of [revision 95b870c](https://github.com/Spydero/PQERP/tree/95b870cc8bd84afc9fe62864c1c717e7e53b316a). The local checkout at `086e921` predates [M11](https://github.com/Spydero/PQERP/blob/95b870cc8bd84afc9fe62864c1c717e7e53b316a/docs/m11-replenishment-and-procurement-planning.md).

Tests used Node 24.22.2, a disposable PostgreSQL database, restricted API grants and synthetic data. The production build and type checks passed, along with 35 unit and database tests, 81 API tests and 30 browser tests. Additional API checks exposed both failures. Both fixes passed local regression checks on 18 December 2026 at `a199b17`. [Verification and release limits](../m11-replenishment-and-procurement-planning.md#verification-and-release-record)
