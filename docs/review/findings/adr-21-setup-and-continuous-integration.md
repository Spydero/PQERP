# ADR-21 · Setup and continuous integration

## Current disposition · 7 December 2026

**Release preparation**

Verify setup in a clean environment during release preparation. Consider automation separately.

7 December 2026 · Evidence revision `559f9777` · [Review index](README.md)

## Original evidence and options considered

Source and documentation review only. No runtime claim beyond the evidence below.

README gives general Node 24, PostgreSQL, install, generation and migration instructions alongside local examples. No tracked GitHub Actions workflow found. Verify a fresh dependency install and consider CI. This review reused installed dependencies. External CI was not checked.

## When to recheck

A clean environment is provisioned or build automation changes.
