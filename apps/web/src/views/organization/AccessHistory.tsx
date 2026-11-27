import { useState } from "react";
import { useRead, type Org } from "../../lib/api";

type Event = {
  id: string; at: string; action: string; actorName: string; actorLogin: string;
  staffName: string | null; staffLogin: string; previousRole: string | null; nextRole: string | null;
};
const labels: Record<string, string> = {
  "staff.created": "Staff account created", "staff.activated": "First password set",
  "staff.setup_reset": "Staff password reset", "member.role_changed": "Role changed",
  "admin.added": "Admin access granted", "operator.added": "Operator access granted",
  "admin.removed": "Admin access removed", "operator.removed": "Operator access removed",
  "invitation.accepted": "Joined organization",
};
export function AccessHistory({ org }: { org: Org }) {
  const history = useRead<Event[]>("organizations/members/history", org.id);
  const [search, setSearch] = useState("");
  const needle = search.trim().toLowerCase();
  const rows = history.data?.filter(e => [e.staffName, e.staffLogin, e.actorName, e.actorLogin]
    .some(value => value?.toLowerCase().includes(needle)));
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "medium", timeZone: org.timezone });
  return <><h1>Access history</h1><section className="panel">
    {history.isPending ? <p>Loading access history…</p> : history.error ? <p role="alert">{history.error.message}</p> :
      !history.data?.length ? <p>No staff access events recorded.</p> : <>
        <label>Filter by name or login<input type="search" value={search} onChange={e => setSearch(e.target.value)} /></label>
        {rows?.length ? <table><thead><tr><th>Time ({org.timezone})</th><th>Action</th><th>Staff member</th><th>Performed by</th></tr></thead>
          <tbody>{rows.map(e => <tr key={e.id}>
            <td><time dateTime={e.at}>{date.format(new Date(e.at))}</time></td>
            <td>{labels[e.action]}{e.nextRole && <div>{e.previousRole && e.previousRole + " → "}{e.nextRole}</div>}</td>
            <td>{e.staffName && <div>{e.staffName}</div>}<small>{e.staffLogin}</small></td>
            <td><div>{e.actorName}</div><small>{e.actorLogin}</small></td>
          </tr>)}</tbody></table> : <p>No matching staff access events.</p>}
      </>}
  </section></>;
}
