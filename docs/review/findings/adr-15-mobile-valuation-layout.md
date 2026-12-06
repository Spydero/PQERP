# ADR-15 · Mobile valuation layout

## Current disposition · 7 December 2026

**Optional mobile improvement**

Consider wider numeric columns during mobile layout work. The observation concerns readability.

7 December 2026 · Evidence revision `559f9777` · [Review index](README.md)

## Original evidence and options considered

Local Chromium with synthetic data and a disposable PostgreSQL database. Other browsers were outside this check.

At 390 CSS pixels valuation cells were roughly 38–50 pixels wide with rows 137–159 pixels tall. Even short values wrapped heavily. Give numeric columns minimum widths and use the existing horizontal scroll area. Verify totals remain readable.

## When to recheck

Table styling changes or mobile acceptance is scheduled.
