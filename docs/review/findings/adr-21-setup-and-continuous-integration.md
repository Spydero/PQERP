# ADR-21 · Setup and continuous integration

## CI verification · 11 December 2026

GitHub Actions verified revision `1b519ec` on an Ubuntu 24.04 runner with Node 24, Python 3.13 and a fresh PostgreSQL 18 database. Dependency installation, the production build, both TypeScript checks, migrations and the restricted runtime grants passed. The runner passed 35 Node unit and database tests, 81 HTTP tests and 30 Chromium workflows. Staging deployment awaits host selection. [Hosted run](https://github.com/Spydero/PQERP/actions/runs/48727891260) · [M8 production release gates](../../m8-acceptance.md)

## Disposition · 7 December 2026

**Release preparation**

Verify setup in a clean environment during release preparation. Consider automation separately.

7 December 2026 · Evidence revision `559f9777` · [Review index](README.md)

## Original evidence and options considered

Source and documentation review only. No runtime claim beyond the evidence below.

README gives general Node 24, PostgreSQL, install, generation and migration instructions alongside local examples. No tracked GitHub Actions workflow found. Verify a fresh dependency install and consider CI. This review reused installed dependencies. External CI was not checked.

## When to recheck

A clean environment is provisioned or build automation changes.
