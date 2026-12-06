# ADR-06 · Manual import attribution

## Current disposition · 7 December 2026

**Audit interpretation**

Keep manual recovery. Use the commerce event to identify the submitter and interpret the import audit as connection attribution. Consider showing both identities together.

7 December 2026 · Evidence revision `559f9777` · [Review index](README.md)

## Original evidence and options considered

Local Node 24 commerce fixture with disposable PostgreSQL, injected operator identity and simulated provider data. Persistence and worker paths were real. Live stores and public authentication were outside this probe.

Authenticated manual recovery is deliberate under the [webhook contract](../../m7-webhook-v1.md). With a default warehouse the fixture imported a new buyer and draft. Commerce event detail identified the submitting Operator while customer creation and sales import audits named the connection creator. No automatic finance posting observed. Show submitter and processing identity together. Preserve signed public intake and authorised recovery. Verify both paths separately.

## When to recheck

Recovery permissions or audit identities change. Check the public authentication boundary separately.
