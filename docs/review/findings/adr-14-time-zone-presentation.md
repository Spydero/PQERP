# ADR-14 · Time zone presentation

## Current disposition · 7 December 2026

**Optional wording improvement**

Preserve business dates and stored instants. Label ambiguous display times when revising those screens.

7 December 2026 · Evidence revision `559f9777` · [Review index](README.md)

## Original evidence and options considered

Local Chromium with synthetic data and a disposable PostgreSQL database. Other browsers were outside this check.

New York browser showed local-time evidence input and EST output. Valuation converts the instant to ISO. Organisation business dates and some browser-local finance and role timestamps coexist. Label ambiguous times and test midnight boundaries. No ledger error demonstrated.

## When to recheck

Date conversion changes or a concrete boundary discrepancy appears.
