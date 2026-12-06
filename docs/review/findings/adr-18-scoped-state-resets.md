# ADR-18 · Scoped state resets

**Partial overlap with ADR-17** · Owner decision pending

7 December 2026 · Merged main `559f9777` · [Review index](README.md)

## Evidence and recommendation

Source and documentation review only. No runtime claim beyond the evidence below.

SKU, warehouse, cutoff and role changes can reset scoped state intentionally. Guard dirty edits without carrying stale context forward. Catalogue loading can still delay entitled users. Finance-only users without catalogue access need not wait for it. No universal block established.

## When to recheck

Loading dependencies or context switching change. Reuse the dirty form check from ADR-17.

## Decision history

No fix approved in this review. Record the date, decision, rationale and any later verification here.
