# PQERP review decisions · 6 December 2026

**7 December 2026 update.** The [individual review outcomes](findings/README.md) supersede the historical pending labels below. All 16 observations have a recorded disposition. M9 and M10 acceptance remains unchanged.

[PR #4](https://github.com/Spydero/PQERP/pull/4) contains the original evidence and proposals for revision 086e921. The titles below are reviewer claims from static inspection. The initial questions below predate testing. See the [M9 investigation and decision record](../m9-review.md) for current evidence on 05, 07, 09 and 13. On 6 December the owner requested implementation. [Local verification](../m9-review.md#local-verification) supersedes the initial assessment below. The owner [accepted four scoped outcomes](../m9-review.md#owner-acceptance) on 6 December. At M9 close the other 17 remained pending. See the M10 decision below. Two walkthrough observations are logged separately in the acceptance record. The review lens is provisional. Record the decision, rationale and date in the last column when agreed.

For ADR-01, the [M8 rehearsal](../m8-acceptance.md) explicitly exercised independent review with sole-owner bypass disabled. Distinguish that configured exception from control over another login. For ADR-05 and ADR-09 consult the [permissions guide](../permissions.md). For ADR-03, ADR-04 and ADR-06 compare the [commerce workflow](../m7-commerce-order-intake.md) and [webhook contract](../m7-webhook-v1.md). Preserving evidence, accepting manual input and attributing actions are separate decisions.

| Source | Reported finding | Lens | Question before deciding | Decision |
|---|---|---|---|---|
| [ADR-01](https://github.com/Spydero/PQERP/pull/4/files) | Admin can bypass two-person approval via staff logins | Policy | Who may control a second approver’s login when independent review is required? | Pending |
| [ADR-02](https://github.com/Spydero/PQERP/pull/4/files) | Webhook row lock is taken before signature check | Verify | Can invalid requests delay valid deliveries under realistic load? | [Accepted in M10 on 7 Dec 2026](../m10-inventory-and-webhooks.md#acceptance-record) |
| [ADR-03](https://github.com/Spydero/PQERP/pull/4/files) | Commerce conflicts can never be cleared | Policy | Should conflicts remain permanent evidence? How should staff record resolution separately? | Pending |
| [ADR-04](https://github.com/Spydero/PQERP/pull/4/files) | Replayed webhook resets imported order to Pending | Verify | Does replay change the order itself or only its displayed intake status? | Pending |
| [ADR-05](https://github.com/Spydero/PQERP/pull/4/files) | Custom roles can't use granted approval rights | Policy | Should delegated grants suffice, or are some approvals reserved for named roles? | [Accepted within M9 scope, 6 Dec 2026](../m9-review.md#owner-acceptance) |
| [ADR-06](https://github.com/Spydero/PQERP/pull/4/files) | Operators can submit unsigned orders attributed to an Admin | Policy | Is manual intake intentional, and whose identity should the audit trail show? | Pending |
| [ADR-07](https://github.com/Spydero/PQERP/pull/4/files) | Malformed or oversized JSON returns 500 | Verify | Verify the response for invalid and oversized bodies. | [Accepted within M9 scope, 6 Dec 2026](../m9-review.md#owner-acceptance) |
| [ADR-08](https://github.com/Spydero/PQERP/pull/4/files) | No rate limiting on sign-in or staff activation | Verify | Check authentication and deployment limits before concluding protection is absent. | Pending |
| [ADR-09](https://github.com/Spydero/PQERP/pull/4/files) | Staff access history omits custom-role assignments | Policy | Which role changes must appear in access history? | [Accepted within M9 scope, 6 Dec 2026](../m9-review.md#owner-acceptance) |
| [ADR-10](https://github.com/Spydero/PQERP/pull/4/files) | Single-page app with no URLs | UX | Do staff need bookmarks, browser history or shareable views? | Pending |
| [ADR-11](https://github.com/Spydero/PQERP/pull/4/files) | Irreversible postings have no confirmation | UX | Which postings need explicit confirmation beyond existing review steps? | Pending |
| [ADR-12](https://github.com/Spydero/PQERP/pull/4/files) | Some Finance buttons can be double-submitted | Verify | Can repeated clicks create duplicate postings or only duplicate requests? | Pending |
| [ADR-13](https://github.com/Spydero/PQERP/pull/4/files) | Finance shows false empty states while loading | Verify | Can staff mistake loading for an empty ledger? | [Accepted within M9 scope, 6 Dec 2026](../m9-review.md#owner-acceptance) |
| [ADR-14](https://github.com/Spydero/PQERP/pull/4/files) | Timestamps mix org timezone and browser timezone | Policy | Which timestamps follow the organisation clock and which follow the viewer? | Pending |
| [ADR-15](https://github.com/Spydero/PQERP/pull/4/files) | Valuation table is unreadable on narrow screens | UX | Which devices must support valuation review? | Pending |
| [ADR-16](https://github.com/Spydero/PQERP/pull/4/files) | Internal IDs shown instead of names or references | UX | Where do staff need a readable reference alongside the ID? | Pending |
| [ADR-17](https://github.com/Spydero/PQERP/pull/4/files) | Navigating away silently discards form input | UX | Which unfinished forms should survive navigation? | Pending |
| [ADR-18](https://github.com/Spydero/PQERP/pull/4/files) | Remount keys reset view state | UX | Which filters and selections should persist when switching views? | Pending |
| [ADR-19](https://github.com/Spydero/PQERP/pull/4/files) | Monolithic Finance component with a shared mutation | Maintenance | Is there demonstrated interference between actions or only maintenance cost? | Pending |
| [ADR-20](https://github.com/Spydero/PQERP/pull/4/files) | Jargon-heavy labels on high-stakes actions | UX | Which terms do operators misunderstand during posting? | Pending |
| [ADR-21](https://github.com/Spydero/PQERP/pull/4/files) | README setup and tests are tied to one machine; no CI | Maintenance | Can another machine run the documented checks, and where is automation configured? | Pending |

## Evidence review · 6 December 2026

At investigation time all decisions were pending. This comparison uses the records at 086e921 and selected source paths. No runtime reproduction was performed.

| IDs | Reading of the evidence |
|---|---|
| 05, 09 | Strong discrepancies. Compare selectable grants with effective checks and assigned roles with the Owner history. The [permissions guide](../permissions.md#L68) explicitly protects some finance actions. That alone does not explain unrelated purchase and return restrictions. The [history requirement](../plan.md#L126) includes role changes. An event can be stored yet absent from Members. |
| 07, 13 | Likely narrow defects in error reporting and loading feedback. Verify malformed and oversized requests separately, and observe Finance with a delayed response. |
| 01 | [Manager provisioning](../plan.md#L113) is deliberate. Independent financial review is also required. Decide whether account separation and audit evidence provide sufficient assurance when a manager controls setup. |
| 03, 06 | [M7](../m7-commerce-order-intake.md#L30) protects reviewed quantities against stale deliveries. It leaves open how to resume a legitimate changed order. [Manual recovery](../m7-webhook-v1.md#L21) is explicit. Check whether staff can trace the submitting user separately from the connection identity. |
| 04, 12 | [M7 duplicate testing](../m7-acceptance.md#L73) preserved one draft. Temporary blocking is a separate question. Similarly, repeated Finance requests alone do not establish duplicate postings. Check each endpoint. |
| 02, 08 | Availability and deployment risks. Assess lock contention and effective limits separately for sign-in and activation. |
| 14, 17 | Verify whether displayed dates mislead staff at cutoffs and whether ordinary navigation loses work. [M7 testing](../m7-acceptance.md#L82) intentionally cleared stale text when changing orders. That does not settle same-order navigation. |
| 10, 11, 15, 16, 18, 20 | Usability questions. Establish the affected task, screen and user before accepting any proposed redesign. |
| 19, 21 | Maintenance and setup concerns. Track separately from transaction correctness. |

## Follow-up verification · 6 December 2026

Tested merged revision `4d370bc` locally with synthetic data. These observations refine the earlier assessments. No implementation decision or change to M9 acceptance.

### Restricted Inventory display · reproduced

In Chromium, the purchasing Owner and Returns reviewer both received HTTP 200 for Main stock by SKU. On hand was 9 MUG-BLUE, 5 NOTE-KRAFT and 0 MUG-BLUE-350. The Owner could list SKUs. The reviewer had inventory.view without catalog.view, received 403 for the catalogue and saw “No inventory yet” plus Create SKU. An empty creation request was denied with 403. No unauthorised write demonstrated.

Workspace skips the catalogue query without catalog.view. Inventory treats the resulting empty list as proof of no inventory. Recommend an inventory-scoped SKU selector, separate loading, denied and empty states, and creation controls gated by catalogue write permission. Preserve catalogue restrictions. Test actual empty inventory, restricted viewers and revocation.

### ADR-02 · locking confirmed, severity conditional

Used the real local API and a disposable migrated PostgreSQL database with two synthetic custom connections and six API pool slots. No external stores. After warm-up, ten valid deliveries alone took 2–3 ms. In ten rounds with eight invalid requests launched alongside each valid request, valid responses took 5–10 ms. All invalid requests returned 401, valid requests returned 202 and the database contained exactly the expected 23 intake orders across all checks.

Held connection A's row for about one second in a test transaction. Sent an invalid request followed by a valid one. PostgreSQL showed the invalid request waiting for the holder and the valid request queued behind the invalid request on SELECT FOR UPDATE. They completed in 999 and 921 ms respectively. Connection B accepted a valid delivery in 5 ms. The artificial holder accounts for most of the delay. This establishes queue participation before authentication. No outage, signature bypass or order loss was observed. Production throughput and provider-specific paths were not tested.

Recommend hardening before public exposure. Read verification material without an exclusive lock, reject invalid signatures early, then lock and recheck current connection identity, credentials and enabled state before accepting. Preserve raw signatures, provider handshakes, tenant isolation and serialised intake. Test pause, rotation, replay and valid concurrent deliveries. Decision pending.

## 6 December 2026 · M10 scope selected

The owner selected the restricted Inventory display and ADR-02 for [M10](../m10-inventory-and-webhooks.md). The measurements above are the baseline. Both fixes await implementation and verification. Of the original 21 findings, four were accepted in M9, one is planned here and 16 remain undecided. Inventory was discovered separately during M9. The two Members screens remain a separate usability question.

## 7 December 2026 · M10 implementation

Both selected findings passed [local verification](../m10-inventory-and-webhooks.md#acceptance-record). Restricted viewers can select stock without catalogue grants. Invalid signatures finish while a connection row remains locked. Valid writes still wait and recheck sender authority. Owner acceptance remains open. The other 16 original decisions and the separate Members navigation question remain unchanged.

## 7 December 2026 · M10 closed

The owner accepted ADR-02 and the separately discovered restricted Inventory issue on revision `0159261`. See the [final screenshot observations, reconciled stock and webhook results](../m10-inventory-and-webhooks.md#owner-acceptance). Five original review outcomes have now been accepted within their documented scope. Sixteen remain undecided. The Members navigation observation remains separate.
