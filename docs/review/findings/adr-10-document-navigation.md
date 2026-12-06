# ADR-10 · Document navigation

**Browser limitation confirmed** · Owner decision pending

7 December 2026 · Merged main `559f9777` · [Review index](README.md)

## Evidence and recommendation

Local Chromium with synthetic data and a disposable PostgreSQL database. Other browsers were outside this check.

Browser stayed at the root URL and reload returned home. Consider stable document links if reopening or sharing matters. Recheck tenant access on every link.

## When to recheck

Deep links become a requirement or routing changes.

## Decision history

No fix approved in this review. Record the date, decision, rationale and any later verification here.
