# ADR-04 · Duplicate webhook delivery

**Temporary block reproduced** · Owner decision pending

7 December 2026 · Merged main `559f9777` · [Review index](README.md)

## Evidence and recommendation

Local Node 24 commerce fixture with disposable PostgreSQL, injected operator identity and simulated provider data. Persistence and worker paths were real. Live stores and public authentication were outside this probe.

Repeating an identical signed custom delivery moved an imported order to Pending. The intake guard rejected it until worker processing restored eligibility on the same draft. A stopped worker extends the block. No duplicate draft observed. Keep completed identical deliveries usable while retaining delivery evidence. Test changed payloads, retries and concurrent arrivals. Preserve provider refetch where notifications alone cannot prove equality.

## When to recheck

Intake, deduplication or worker retry logic changes. Test each provider separately.

## Decision history

No fix approved in this review. Record the date, decision, rationale and any later verification here.
