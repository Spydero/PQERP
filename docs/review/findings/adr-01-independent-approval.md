# ADR-01 · Independent approval

**Reproduced via API** · Owner decision pending

7 December 2026 · Merged main `559f9777` · [Review index](README.md)

## Evidence and recommendation

Local API, synthetic accounts and disposable PostgreSQL on Node 24. No real funds.

One tester acting as Admin provisioned and activated an Operator, prepared a covered transfer under that login and approved and posted as Admin through the API. The threshold was INR 200 and sole-owner bypass was off. Distinct account checks worked. They cannot establish distinct people when one person controls both credentials. Company-managed setup is intentional. Decide whether managers are trusted or require independent activation and recovery for covered workflows. Preserve thresholds, ordinary delegation and the explicit owner exception. Retest both genuine colleagues and the same-person scenario. See [permissions](../../permissions.md).

## When to recheck

Staff credential control or approval policy changes, or before relying on two independent people.

## Decision history

No fix approved in this review. Record the date, decision, rationale and any later verification here.
