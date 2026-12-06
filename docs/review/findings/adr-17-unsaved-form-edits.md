# ADR-17 · Unsaved form edits

## Current disposition · 7 December 2026

**Optional draft protection**

Leaving a form can discard unsaved edits. Consider a warning if preserving unfinished work becomes a requirement.

7 December 2026 · Evidence revision `559f9777` · [Review index](README.md)

## Original evidence and options considered

Local Chromium with synthetic data and a disposable PostgreSQL database. Other browsers were outside this check.

Entered a reference, navigated away and reopened the form in Chromium. The field was blank. Protect dirty edits on departure. Keep saved records and organisation boundaries intact.

## When to recheck

Navigation or draft persistence changes.
