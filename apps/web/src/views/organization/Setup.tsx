import { fields, useWrite, useRead } from "../../lib/api";
export function Setup({ onCreated }: { onCreated: (id: string) => void }) {
  const save = useWrite<{ id: string }>("", (v) => onCreated(v.id));
  return (
    <section className="panel narrow">
      <h1>Create organization</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate({ path: "organizations", body: fields(e.currentTarget) });
        }}
      >
        <label>
          Organization name
          <input name="name" required />
        </label>
        <label>
          First warehouse
          <input name="warehouse" required />
        </label>
        <label>
          Stock-cost currency
          <input
            name="currency"
            list="currencies"
            maxLength={3}
            placeholder="ISO code"
            required
          />
        </label>
        <datalist id="currencies">
          {Intl.supportedValuesOf("currency").map((c) => (
            <option key={c}>{c}</option>
          ))}
        </datalist>
        <label>
          Business time zone
          <input
            name="timezone"
            defaultValue={Intl.DateTimeFormat().resolvedOptions().timeZone}
            required
          />
        </label>
        <button disabled={save.isPending}>Create organization</button>
      </form>
      <p role="alert">{save.error?.message}</p>
    </section>
  );
}
type Member = {
  userId: string;
  role: string;
  accessRole?: { name:string } | null;
  user: { name: string; email: string; staffCode: string | null };
};
export function Members({ org, isOwner, openHistory }: { org: string; isOwner: boolean; openHistory: () => void }) {
  const options = useRead<{ id: string; name: string }[]>("organizations/access/role-options", org, isOwner);
  const list = useRead<Member[]>("organizations/members", org);
  const write = useWrite(org);
  const provision = useWrite<{ id: string; staffCode: string; code: string }>(org);
  return (
    <>
      <div className="heading"><h1>Members</h1>
        {isOwner && <button className="secondary" onClick={openHistory}>Access history</button>}
      </div>
      <section className="panel">
        <h2>Create staff account</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const { role, ...staff } = fields(form);
            const assignment = role && role !== "Operator" && role !== "Admin" ? { accessRoleId: role } : { role };
            provision.mutate({
              path: "organizations/members",
              body: { ...staff, ...assignment },
            }, { onSuccess: () => form.reset() });
          }}
        >
          <label>
            Staff name<input name="name" required />
          </label>
          <label>Staff login<input name="staffCode" autoCapitalize="none" minLength={3} maxLength={40} required />
          </label>
          {isOwner && <label>Role
            <select name="role" defaultValue="Operator">
              <option>Operator</option><option>Admin</option>
              {options.data?.map(role => <option key={role.id} value={role.id}>{role.name}</option>)}
            </select>
          </label>}
          <button disabled={provision.isPending}>Create staff account</button>
        </form>
      </section>
      {provision.error && <p role="alert">{provision.error.message}</p>}
      {provision.data && list.data?.some(m => m.userId === provision.data.id) && <section className="panel" role="status"><h2>First sign-in</h2>
        <p>Give {provision.data.staffCode} this one-time setup code privately. It expires in 24 hours.</p>
        <code>{provision.data.code}</code>
        <p>On the sign-in page, choose Set up staff password.</p>
        <button className="secondary" onClick={() => provision.reset()}>Done</button>
      </section>}
      <section className="panel">
        <h2>Organization members</h2>
        {list.data?.map((m) => (
          <div className="row member-row" key={m.userId}>
            <span>
              {m.user.name} · {m.user.staffCode ?? m.user.email}
            </span>
            <span>{m.accessRole?.name ?? m.role}</span>
            {((m.role === "Operator" && (!m.accessRole || isOwner)) || (isOwner && m.role === "Admin")) && (
              <div className="actions">
              {m.user.staffCode && <button className="secondary" disabled={provision.isPending}
                onClick={() => { if (window.confirm("Reset this staff password and end current sessions?")) provision.mutate({path:"organizations/members/"+m.userId+"/setup"}); }}>Reset staff password</button>}
              {isOwner && <button className="secondary" disabled={write.isPending} onClick={() =>
                write.mutate({
                  path: "organizations/members/" + m.userId, method: "PATCH",
                  body: { role: m.role === "Admin" ? "Operator" : "Admin" },
                })
              }>{m.role === "Admin" ? "Change to Operator" : "Change to Admin"}</button>}
              <button
                className="secondary"
                disabled={write.isPending}
                onClick={() =>
                  write.mutate({
                    path: "organizations/members/" + m.userId,
                    method: "DELETE",
                  })
                }
              >
                Remove access
              </button>
              </div>
            )}
          </div>
        ))}
      </section>
      <p role="alert">{write.error?.message || list.error?.message || options.error?.message}</p>
    </>
  );
}
