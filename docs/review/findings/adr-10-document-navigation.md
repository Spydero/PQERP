# ADR-10 · Document navigation

## Current disposition · 7 December 2026

**Optional navigation improvement**

Keep in-app navigation. Consider stable links if sharing or restoring document locations becomes necessary.

7 December 2026 · Evidence revision `559f9777` · [Review index](README.md)

## Original evidence and options considered

Local Chromium with synthetic data and a disposable PostgreSQL database. Other browsers were outside this check.

Browser stayed at the root URL and reload returned home. Consider stable document links if reopening or sharing matters. Recheck tenant access on every link.

## When to recheck

Deep links become a requirement or routing changes.
