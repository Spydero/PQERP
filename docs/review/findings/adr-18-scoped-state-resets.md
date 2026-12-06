# ADR-18 · Scoped state resets

## Current disposition · 7 December 2026

**Keep context resets**

Preserve resets when access or stock context changes. Track any unsaved edit protection under ADR-17.

7 December 2026 · Evidence revision `559f9777` · [Review index](README.md)

## Original evidence and options considered

Source and documentation review only. No runtime claim beyond the evidence below.

SKU, warehouse, cutoff and role changes can reset scoped state intentionally. Guard dirty edits without carrying stale context forward. Catalogue loading can still delay entitled users. Finance-only users without catalogue access need not wait for it. No universal block established.

## When to recheck

Loading dependencies or context switching change. Reuse the dirty form check from ADR-17.
