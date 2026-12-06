# ADR-08 · Authentication throttling

## Current disposition · 7 December 2026

**Deployment check**

Verify production throttling, proxy identity and shared limits before public exposure.

7 December 2026 · Evidence revision `559f9777` · [Review index](README.md)

## Original evidence and options considered

Source and documentation review only. No runtime claim beyond the evidence below.

Installed Better Auth enables production throttling by default with memory storage. No explicit separate activation limiter found in server setup. Verify proxy identity, activation coverage and shared limits across replicas before public exposure. No production abuse test. The blanket absence claim is unsupported.

## When to recheck

Before public exposure and after proxy, replica or authentication changes.
