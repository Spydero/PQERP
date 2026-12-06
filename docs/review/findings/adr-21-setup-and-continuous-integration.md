# ADR-21 · Setup and continuous integration

**Tooling gap, fresh install unverified** · Owner decision pending

7 December 2026 · Merged main `559f9777` · [Review index](README.md)

## Evidence and recommendation

Source and documentation review only. No runtime claim beyond the evidence below.

README gives general Node 24, PostgreSQL, install, generation and migration instructions alongside local examples. No tracked GitHub Actions workflow found. Verify a fresh dependency install and consider CI. This review reused installed dependencies. External CI was not checked.

## When to recheck

A clean environment is provisioned or build automation changes.

## Decision history

No fix approved in this review. Record the date, decision, rationale and any later verification here.
