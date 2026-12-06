# M9 · Correct reporting and clarify delegated access

**6 December 2026 · Closed. [Owner acceptance and follow-ups](#owner-acceptance) supersede the earlier planning and progress entries.** This is the investigation record for four items from [PR #4](https://github.com/Spydero/PQERP/pull/4). The [review register](review/2026-12-06-decision-log.md) retains the other 17. M8 [production conditions](m8-acceptance.md) remain unchanged.

## Original proposal before implementation

| Item | Evidence | Recommendation awaiting owner decision |
|---|---|---|
| 07 | Two client errors produce 500 | Correct both responses and protect sensitive input in logs. |
| 09 | A saved assignment is absent from Members | Include existing evidence and improve future role transitions where necessary. |
| 13 | Unknown balances and counts appear empty | Distinguish waiting, failure, empty and populated results. |
| 05a | Return authorisation differs between API and screen | Confirm which actions the existing grant includes. Align the controls with that decision. |
| 05b | Sensitive actions have additional checks | Retain restrictions. Clarify labels and test the exact boundaries before considering any change in authority. |

For each decision append date, decision maker, accepted scope or deferral, business reason, protected behaviour and follow-up reference here. Keep earlier entries. Record implementation and verification separately. Silence leaves the item pending.

## Investigation baseline

On 6 December, tested local main `086e921` on macOS, Node 24.22.2, PostgreSQL 18.6 with repository migrations on a disposable cluster. Used synthetic data only. The API parser ran over loopback. Role probes mounted the repository routers with injected test identities and real database transactions, bypassing sign-in. UI checks rendered React components with controlled query state. These were exploratory probes. Browser timing, authenticated end-to-end posting, production grants and the full regression suite remain untested. The baseline services were stopped. Implementation checks subsequently reused the isolated cluster.

## ADR-07 · Request errors

**Observed.** POST JSON to `/api/staff/activate` with a lone opening brace and separately a valid object containing 110,000 ASCII characters. Both returned 500 and “Request failed.” An empty object reached validation and returned 422. In `apps/api/src/server.ts` unrecognised parser exceptions reach the generic logger, which can include rejected input.

**Proposed steps.** First capture those cases in HTTP tests. Recognise the parser's malformed JSON and size-limit errors explicitly. Return safe messages in the existing JSON envelope with 400 and 413 respectively. Check logs and responses with a synthetic secret marker. Never echo the body or trust arbitrary exception status values.

**Acceptance and limits.** Test valid requests, exact size boundary, schema errors, authorisation, conflicts, readiness and unexpected failures. Preserve 422, existing domain statuses, genuine 500s, limits, origin checks and authentication. Check the separate raw webhook parser and signature contract independently. No change to signing or accepted payloads.

## ADR-09 · Owner access history

**Observed.** Assign Buyer through PUT `/organizations/access/members/:id`. The Owner's access endpoint returned `finance.access.member.assigned`. Members history returned an empty array for the same organisation. The custom member received 403 on history as required. The [approved history requirement](plan.md#staff-access-history) includes role changes. The evidence exists in the roles view.

**Cause.** The assignment route writes an object with before and after fields via the Finance audit helper. The Members query filters that action out and decodes older Role arrays. Adding only an action label would still lose transition details.

**Proposed steps.** Add a failing history test using both event formats. Extend the scoped reader and Members label mapping. Inspect preset changes, custom-to-custom changes and removal for missing previous identity. Capture stable role IDs and names at assignment time for future transitions where incomplete. For older events show only supported facts, with an explicit unknown or recorded ID when needed. Avoid inferring a historical name from today's role or mistaking the Operator storage fallback for the effective role.

**Acceptance and limits.** Exercise preset → custom → renamed custom → another custom → preset, removal, legacy invitations, search and ordering. Verify actor, affected member, time and available before/after values once per event. Preserve Owner-only visibility, tenant isolation, existing Roles history and all original audit rows. No bulk rewriting, credential exposure or unrelated Finance events.

## ADR-13 · Finance while data is unavailable

**Observed.** With no documents result, Billing rendered “No posted invoices or bills.” Cash & Bank rendered “Awaiting reconciliation (0)”. Both matched the successful empty render. Cash Flow showed its heading and dates without a total in the probe. No incorrect posted amount was demonstrated. In `Finance.tsx`, an absent documents result becomes an empty list.

**Proposed steps.** Delay the documents response in a browser regression. Gate each dependent summary, count, list and selected detail on its own query. Show accessible loading feedback, a usable error state and a true empty message only after success. Match wording to outstanding balances. Keep useful same-scope data visible during refresh with a freshness indication. Treat setup, receipt evidence and flow separately.

**Acceptance and limits.** Exercise delayed populated, successful empty, failed, retry and background refresh cases. Switch organisation and date range while waiting. Check no stale cross-scope data, false zero or lost selection. Preserve monetary arithmetic, filters, posting, permissions and independent panels. No Finance rewrite.

## ADR-05 · Separate delegation from exceptional approvals

**Observed.** A custom member stored as Operator with purchase approval, return authorisation and physical return posting passed the purchase confirmation and return authorisation permission checks, reaching missing-record lookups just as Owner did. These probes deliberately used absent IDs and establish no successful posting. Disposal stopped earlier with 403 for the custom member. Owner reached the lookup.

**05a · Ordinary actions.** The editor offers “Authorise returns”. The API uses that grant for authorisation and cancellation. Receipt and issue detail pass the preset management flag to Returns. With one eligible unit the component hid Authorize return when that flag was false and showed it when true. This is a concrete mismatch for an otherwise eligible delegate. Confirm whether both actions belong together. If delegation stands, pass separate action permissions through both detail screens. Avoid enabling disposal with the same flag. If the business reserves authorisation, reconcile existing grants explicitly before changing server enforcement.

**05b · Exceptions.** [M3 role rules](m3-purchasing-and-sales.md) and the [permissions matrix](permissions.md) protect write-offs. The purchase review route accepts purchase approval, but an approved arrival crossing a reviewed count passes a count ID to receipt posting, which checks the preset role. This path was traced in source only. Ordinary purchase approval does not establish authority to override a count. Keep both protections and explain exceptions in the editor and action screens. Any extension needs an explicit decision and a separate narrowly scoped permission review.

**Acceptance and limits.** Build valid purchase, counted receipt, shipment and held-return fixtures. Test Owner, Admin, Operator, delegated, missing and revoked grants through UI and direct requests. Cover ordinary confirmation, arrival approval and rejection, authorise, cancel, physical processing and disposal independently. Check denied attempts leave stock and audit evidence consistent, retries post once and other organisations stay inaccessible. Preserve count checks, revisions, independent Finance review, sole-owner policy, staff provisioning and Owner-only administration. Never promote custom members globally.

## Delivery and acceptance

1. Record decisions per row. Start independent regression cases for approved 07, 09 and 13. Resolve 05 separately so it cannot silently expand authority.
2. Deliver small isolated changes with before and after results. Run focused API, PostgreSQL and browser tests plus type checks. Recheck staff, purchasing, returns and Finance controls. Revert the affected change if history leaks, permissions widen or posting changes. Retain evidence.
3. At close append tested revision, environment, commands, outcomes and remaining release work here. Update change notes, roadmap, README, workflow map for changed evidence paths, permissions and affected walkthroughs. This was the original close plan. Production sign-off remains separate.

## Local verification

**6 December 2026 · Implementation requested by the project owner.** The earlier proposal remains as history. Implemented 07, 09, 13 and the ordinary authorisation controls in 05a. For 05b the implementation retains the existing server restrictions and clarifies the role labels. No grant expansion, migration, historical rewrite or posting change. The other 17 findings remain outside this work.

Tested the application and tests on planning commit `c152c96` with staged tree `5cd923a958332bd24963e742b461a52f1bfb83c8` before documentation updates. macOS, Node 24.22.2, PostgreSQL 18.6, migrated disposable database, local Express and Next development servers, Playwright Chromium, synthetic organisations.

- Both TypeScript projects passed. The 15 Playwright cases in m9, admin, finance, finance-controls, sales and purchasing passed. An initial date-error assertion failed after adding retry text. Rendering the original message separately restored the existing check.
- Three Node integration cases in staff and database-readiness passed, including legacy ID fallback. Owner search showed the historical role transition after removal. A custom member was denied history.
- Invalid and oversized JSON returned 400 and 413. Invalid fields retained 422. The synthetic marker was absent from responses and the inspected API log.
- Delayed documents, failure, retry and successful empty results passed. Existing invoicing, payment, reconciliation and date checks passed.
- A delegate authorised and cancelled a customer return without physical posting controls. Revocation removed approval after reload. Owner disposal and reviewed purchase arrival scenarios passed. A separate staff sign-in verified supplier approval visibility.
- Older events retain only the evidence originally captured. A previous custom ID can appear instead of a name. Older removals without a role snapshot cannot be reconstructed reliably. Staff creation and initial assignment remain separate events.

No production build, full regression, live merchant run or release approval. Concurrent role renames, all historical variants, direct denial of every exceptional action and cross-organisation refresh timing were not exhaustively exercised. [M8 release gates](m8-acceptance.md) remain open.

### Owner walkthrough

Use synthetic data and separate browser profiles for Owner and staff. Record pass or failure, account role, document reference and unexpected behaviour here. Avoid copying passwords or setup codes.

1. **Supplier return.** As the purchasing reviewer open Receipts → RB-208. Authorise one eligible unit. Cancel the unused authorisation with a reason. Confirm there is no dispatch or write-off action and no stock movement.
2. **Assignment and history.** As purchasing Owner change the reviewer to Operator, refresh the staff session and confirm approval disappears. Restore Returns reviewer. In Members → Access history search for the reviewer and verify both transitions, actor and times. Staff must have no history access.
3. **Finance.** With the Finance account throttle the browser network and reload before opening Billing or Cash & Bank. Confirm loading feedback precedes amounts and counts. Open an existing document and check the displayed amount and navigation. Failure and retry are automated.
4. **Optional customer check.** In Sales test data inspect the posted issue and its return history. The automated suite already exercises delegated customer approval, cancellation and revocation.

No need to rebuild stock, run commerce intake, close valuation or manually send malformed requests for this review.

### Owner walkthrough progress · 6 December 2026

On local revision `4218cfc`, the Owner verified staff history and restored the Returns reviewer grant. The reviewer authorised one unit on RB-208 with reason “Defected”. The screenshot showed cancellation controls. A subsequent database check found that authorisation still open with zero stock entries. The separate one-unit dispatch remains posted. Two units remain eligible. Cancellation verification and Finance walkthrough remain open.

Follow up separately on finding custom role assignment across the two Members screens and the misleading empty Inventory prompt shown to a reviewer without catalogue access. No permission change agreed.

**Supplier return passed · 6 December 2026.** The reviewer cancelled the one-unit authorisation on RB-208. The screen retained the cancelled record and restored eligibility from two to three units. The isolated database confirmed zero stock entries for the cancellation and one for the earlier posted return. Only the Finance walkthrough remains in the planned owner checks.

## Owner acceptance

**6 December 2026 · Passed and closed.** The project owner confirmed the remaining walkthrough passed and accepted the four scoped changes on revision `4218cfc`. This closure updates records only. Earlier pending entries describe the sequence of testing.

| Finding | Result and basis for acceptance |
|---|---|
| ADR-07 · API errors | Automated requests returned 400 for malformed JSON, 413 for oversized input and 422 for field validation. The synthetic marker stayed out of the inspected log and responses. |
| ADR-09 · Access history | The owner saw the initial custom assignment, named role transitions, actor and local timestamps. Automated checks covered renaming, removal, legacy IDs and denial to non-owners. Existing audit records remain intact. |
| ADR-05 · Delegated returns | The owner restored Returns reviewer and checked its three grants. The reviewer authorised and cancelled one unit on RB-208. Eligibility returned from two to three. Database verification found no stock entry for the cancelled return and one for the earlier dispatch. Automated customer tests covered revocation. Disposal and count overrides remain restricted. |
| ADR-13 · Finance | The owner reported the final Billing, Cash & Bank and Cash Flow walkthrough passed. Automated checks separately covered delayed documents, failed loading, retry and valid empty results. Posting and calculations remain unchanged. |

### Verification scope

The [local verification record](#local-verification) describes the isolated environment, the initial date-message regression and its successful rerun. The following checks passed on the implementation. Documentation closure did not repeat the application suites.

- API and web type checks with `tsc -p apps/api` and `tsc -p apps/web`.
- 15 Chromium workflow and HTTP cases with `playwright test tests/{m9,admin,finance,finance-controls,sales,purchasing}.spec.ts`.
- Three PostgreSQL cases with `node --import tsx --test tests/staff.integration.ts tests/database-readiness.integration.ts`.

### Follow-ups outside M9

1. **Finding the role selector.** Members offers preset shortcuts. Assigning a named role requires Roles & approvals → Members. Consider a direct link or a shared selector while preserving Owner authority.
2. **Inventory without catalogue access.** The reviewer saw “No inventory yet” and Create SKU despite existing receipts. Investigate the empty state and action visibility for inventory viewers without catalogue rights. The screenshot establishes a misleading prompt. It does not establish successful unauthorised creation.

Both observations await a scope decision. The [review register](review/2026-12-06-decision-log.md) keeps the other 17 original findings pending. No new rights were granted. Full regression, production build and deployment were outside this acceptance. The [M8 release hold](m8-acceptance.md) continues.
