import { useState } from "react";
import { fields, useRead, useWrite } from "../../lib/api";

type NamedRole = {
  id: string;
  name: string;
  rights: string[];
  revision: number;
};
type Access = {
  history: {
    id: string;
    action: string;
    at: string;
    changes: unknown;
    actor: { name: string };
  }[];
  rights: Record<string, string>;
  roles: NamedRole[];
  members: {
    userId: string;
    role: string;
    accessRoleId: string | null;
    user: { name: string; email: string; staffCode?: string | null };
  }[];
  presets: Record<string, string[]>;
  policy: { allowSoleOwner: boolean; transferReviewAmount: string | null };
};
export function Roles({ org }: { org: string }) {
  const query = useRead<Access>("organizations/access", org);
  const [tab, setTab] = useState("Members");
  const [edit, setEdit] = useState("");
  const [template, setTemplate] = useState("Operator");
  const write = useWrite(org);
  const data = query.data;
  if (!data)
    return <p>{query.error?.message ?? "Loading organisation access…"}</p>;
  const role = data.roles.find((r) => r.id === edit);
  const rightsFor = (id: string) =>
    data.roles.find((r) => r.id === id)?.rights ?? data.presets[id] ?? [];
  const options = (
    <>
      {Object.keys(data.presets)
        .filter((k) => k !== "Owner")
        .map((k) => (
          <option key={k}>{k}</option>
        ))}
      {data.roles.map((r) => (
        <option value={r.id} key={r.id}>
          {r.name}
        </option>
      ))}
    </>
  );
  return (
    <section className="access-workspace">
      <h1>Roles &amp; approvals</h1>
      <div
        className="access-sections"
        role="group"
        aria-label="Access settings sections"
      >
        {["Members", "Roles", "Approval rules", "Change history"].map((t) => (
          <button
            className="secondary"
            aria-pressed={t === tab}
            key={t}
            onClick={() => {
              write.reset();
              setTab(t);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="panel access-content">
        {tab === "Change history" &&
          (data.history.length ? (
            <ul>
              {data.history.map((e) => (
                <li key={e.id}>
                  <details>
                    <summary>
                      {
                        {
                          "finance.access.role.saved": "Role saved",
                          "finance.access.member.assigned": "Role assigned",
                          "finance.access.policy.saved":
                            "Approval rules updated",
                          "member.role_changed": "Membership changed",
                        }[e.action]
                      }{" "}
                      · {e.actor.name} · {new Date(e.at).toLocaleString()}
                    </summary>
                    <pre>{JSON.stringify(e.changes, null, 2)}</pre>
                  </details>
                </li>
              ))}
            </ul>
          ) : (
            <p>No access changes recorded.</p>
          ))}
        {tab === "Members" &&
          data.members.map((m) => (
            <MemberAccess
              key={m.userId + String(m.accessRoleId) + m.role}
              org={org}
              member={m}
              data={data}
            />
          ))}
        {tab === "Roles" && (
          <>
            <label>
              Role to edit
              <select value={edit} onChange={(e) => setEdit(e.target.value)}>
                <option value="">New role</option>
                {data.roles.map((r) => (
                  <option value={r.id} key={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            {!role && (
              <label>
                Copy permissions from
                <select
                  value={template}
                  onChange={(e) => setTemplate(e.target.value)}
                >
                  {options}
                </select>
              </label>
            )}
            <form
              key={[edit, template, role?.revision].join("/")}
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                write.mutate(
                  {
                    path: "organizations/access/roles",
                    body: {
                      id: role?.id,
                      name: form.get("name"),
                      revision: role?.revision ?? 0,
                      rights: form.getAll("right"),
                    },
                  },
                  { onSuccess: (value) => setEdit((value as NamedRole).id) },
                );
              }}
            >
              <label>
                Role name
                <input name="name" required defaultValue={role?.name} />
              </label>
              {Array.from(
                new Set(Object.keys(data.rights).map((k) => k.split(".")[0])),
              ).map((area) => (
                <fieldset key={area}>
                  <legend>{area[0].toUpperCase() + area.slice(1)}</legend>
                  {Object.entries(data.rights)
                    .filter(([k]) => k.startsWith(area + "."))
                    .map(([k, label]) => (
                      <label className="role-choice" key={k}>
                        <input
                          type="checkbox"
                          name="right"
                          value={k}
                          defaultChecked={rightsFor(
                            role?.id ?? template,
                          ).includes(k)}
                        />
                        {label}
                      </label>
                    ))}
                </fieldset>
              ))}
              <button disabled={write.isPending}>Save role</button>
            </form>
          </>
        )}
        {tab === "Approval rules" && (
          <form
            key={JSON.stringify(data.policy)}
            onSubmit={(e) => {
              e.preventDefault();
              const f = fields(e.currentTarget);
              write.mutate({
                path: "organizations/access/policy",
                method: "PUT",
                body: {
                  allowSoleOwner: f.sole === "on",
                  transferReviewAmount: f.threshold || null,
                },
              });
            }}
          >
            <p>
              Refunds and supplier payments require approval from an Owner or
              Admin who did not prepare the draft.
            </p>
            <label className="role-choice">
              <input
                name="sole"
                type="checkbox"
                defaultChecked={data.policy.allowSoleOwner}
              />
              Allow an Owner to self-post when they are the only member
            </label>
            <label>
              Require approval for transfers at or above (organisation currency)
              <input
                name="threshold"
                type="number"
                min=".01"
                step=".01"
                defaultValue={data.policy.transferReviewAmount ?? ""}
              />
            </label>
            <button disabled={write.isPending}>Save approval rules</button>
          </form>
        )}
        {write.error && <p role="alert">{write.error.message}</p>}
        {write.isSuccess && <p role="status">Saved.</p>}
      </div>
    </section>
  );
}
function MemberAccess({
  org,
  member: m,
  data,
}: {
  org: string;
  member: Access["members"][number];
  data: Access;
}) {
  const [choice, setChoice] = useState(m.accessRoleId ?? m.role);
  const write = useWrite(org);
  const custom = data.roles.find((r) => r.id === choice);
  return (
    <section className="access-member" role="group" aria-label={m.user.name}>
      <div className="access-member-row">
        <div className="access-identity">
          <h2>{m.user.name}</h2>
          <small>{m.user.staffCode || m.user.email}</small>
        </div>
        {m.role === "Owner" ? (
          <span className="access-owner">Owner</span>
        ) : (
          <div className="access-assignment">
            <label>
              Assigned role
              <select
                value={choice}
                onChange={(e) => setChoice(e.target.value)}
              >
                {Object.keys(data.presets)
                  .filter((k) => k !== "Owner" || m.role === "Owner")
                  .map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                {data.roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              disabled={
                write.isPending || choice === (m.accessRoleId ?? m.role)
              }
              onClick={() =>
                write.mutate({
                  path: "organizations/access/members/" + m.userId,
                  method: "PUT",
                  body: custom ? { accessRoleId: choice } : { role: choice },
                })
              }
            >
              Assign role
            </button>
          </div>
        )}
      </div>
      <details>
        <summary>Effective access preview</summary>
        {choice === "Owner" && (
          <p>
            Organisation ownership, member and policy administration, and live
            invoicing sign-off.
          </p>
        )}
        {["Owner", "Admin"].includes(choice) && (
          <p>
            Finance posting and approvals, warehouse and staff administration.
            Independent review applies to covered drafts.
          </p>
        )}
        <ul>
          {(custom?.rights ?? data.presets[choice] ?? []).map((k) => (
            <li key={k}>{data.rights[k]}</li>
          ))}
        </ul>
      </details>
      {write.error && <p role="alert">{write.error.message}</p>}
    </section>
  );
}
