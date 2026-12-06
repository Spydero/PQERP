# ADR-12 · Repeated submissions

**Duplicate notes reproduced** · Owner decision pending

7 December 2026 · Merged main `559f9777` · [Review index](README.md)

## Evidence and recommendation

Local Node 24 commerce fixture with disposable PostgreSQL, injected operator identity and simulated provider data. Persistence and worker paths were real. Live stores and public authentication were outside this probe.

Two identical note requests stored two events. Some reconciliation and disposition controls lack pending guards. State checks exist on registration and resolution. Duplicate accounting postings were not established. Disable in-flight actions and test retries per operation before adding deduplication. Allow intentional repeat notes.

## When to recheck

Mutation guards or retry handling change. Investigate other actions only with specific evidence.

## Decision history

No fix approved in this review. Record the date, decision, rationale and any later verification here.
