# Staff onboarding change log

## 28 Nov 2026 · Company-managed logins

**Decision.** Adopt SAP Business One’s direct user provisioning model. An authorized manager creates a company login and assigns a role before the employee’s first session. PQERP gives the employee a one-time code to choose their own password. The organization keeps control over access and recovery. [SAP Business One user setup](https://help.sap.com/docs/sap_business_one/68a2e87fb29941b5bf959a184d9c6727/4506da3dd8696c30e10000000a114a6b.html)

| Area | Change |
|---|---|
| Members | Owners create Admins or Operators. Admins create Operators. The server checks the manager’s current authority on creation, reset and removal. |
| Credentials | A staff login is unique across the installation and remains reserved after removal. The creation form explains that the same display name can be used with a fresh login. The manager receives a random setup code shown once. Only the digest and expiry are stored. The employee has 24 hours to activate and set their password. |
| Recovery and removal | A manager can replace a lost code or password. Reset ends active sessions. Removal clears the membership and managed credentials, retaining the user and attributable audit events. Existing personal logins retain access to their other organizations. |
| Transition | Replaced the mail-based workflow, its UI, endpoints, delivery configuration and dependency. A forward migration drops the pending-link table and adds nullable staff fields. Previously activated memberships and historical audit records are preserved. |
| Documentation | Updated the milestone plan, role matrix, decision register, setup instructions and this change log. Applied migration files remain in sequence for upgrades. |
| Verification | The production web build, API and web type checks, 19 API tests, five Chromium workflows and eight database tests passed locally. The browser covered direct Admin creation, first password setup, Operator provisioning and loss of access in an open session. Database checks covered expired codes, replacement codes, concurrent activation and retained audit attribution. |
| Development upgrade | The restricted application login successfully provisioned a staff account in a rolled-back transaction. Before and after the migration, development held one user, one membership, three warehouses and 13 audit events. |

## 28 Nov 2026 · Staff access history visibility approved

Only the organization’s Owner may read **Members → Access history**, including events involving removed accounts and staffing actions performed by Admins. The read-only screen and its API now enforce this rule. The view uses existing audit records and supports filtering by actor or staff login. Verified that an Owner sees both events for a removed account and that direct Admin and Operator requests are denied, including when the same person owns a different organization. [Plan and acceptance cases](plan.md#staff-access-history)
