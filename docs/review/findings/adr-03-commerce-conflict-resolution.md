# ADR-03 · Commerce conflict resolution

## Current disposition · 7 December 2026

**Commerce safeguard**

Keep conflicting imports on hold. Consider a separate disposition only if operations needs a way to retire or replace them.

7 December 2026 · Evidence revision `559f9777` · [Review index](README.md)

## Original evidence and options considered

Local Node 24 commerce fixture with disposable PostgreSQL, injected operator identity and simulated provider data. Persistence and worker paths were real. Live stores and public authentication were outside this probe.

Changed and cancelled Shopify cases stayed in Review after corrected data, a disposition note and replay. Allocation and shipping remained blocked. Replay can report success while skipping a conflicted order. The [commerce guide](../../m7-commerce-order-intake.md) protects stale drafts. Keep that protection. Decide whether staff need a terminal disposition or linked replacement. Make replay outcomes explicit and retain original evidence.

## When to recheck

A disposition or replacement workflow is agreed, or replay handling changes.
