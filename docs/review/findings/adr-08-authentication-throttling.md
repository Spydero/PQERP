# ADR-08 · Authentication throttling

**Deployment dependent** · Owner decision pending

7 December 2026 · Merged main `559f9777` · [Review index](README.md)

## Evidence and recommendation

Source and documentation review only. No runtime claim beyond the evidence below.

Installed Better Auth enables production throttling by default with memory storage. No explicit separate activation limiter found in server setup. Verify proxy identity, activation coverage and shared limits across replicas before public exposure. No production abuse test. The blanket absence claim is unsupported.

## When to recheck

Before public exposure and after proxy, replica or authentication changes.

## Decision history

No fix approved in this review. Record the date, decision, rationale and any later verification here.
