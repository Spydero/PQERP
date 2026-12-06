# ADR-15 · Mobile valuation layout

**Browser issue reproduced** · Owner decision pending

7 December 2026 · Merged main `559f9777` · [Review index](README.md)

## Evidence and recommendation

Local Chromium with synthetic data and a disposable PostgreSQL database. Other browsers were outside this check.

At 390 CSS pixels valuation cells were roughly 38–50 pixels wide with rows 137–159 pixels tall. Even short values wrapped heavily. Give numeric columns minimum widths and use the existing horizontal scroll area. Verify totals remain readable.

## When to recheck

Table styling changes or mobile acceptance is scheduled.

## Decision history

No fix approved in this review. Record the date, decision, rationale and any later verification here.
