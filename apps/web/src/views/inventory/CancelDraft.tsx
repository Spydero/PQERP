import { useState } from "react";
import { fields, useWrite } from "../../lib/api";

export function CancelDraft({ orgId, path, revision }: { orgId: string; path: string; revision: number }) {
  const [confirming, setConfirming] = useState(false);
  const cancel = useWrite(orgId);
  if (!confirming) return <button className="secondary" onClick={() => setConfirming(true)}>Cancel draft</button>;
  return <form onSubmit={(e) => {
    e.preventDefault();
    cancel.mutate({ path: path + "/cancel", body: { revision, reason: fields(e.currentTarget).reason } });
  }}>
    <label>Cancellation reason<input name="reason" required maxLength={160} /></label>
    <p>Cancellation keeps this document in history. To resume, create a new draft.</p>
    <div className="actions"><button disabled={cancel.isPending}>Confirm cancellation</button>
      <button type="button" className="secondary" onClick={() => setConfirming(false)}>Keep draft</button></div>
    {cancel.error && <p role="alert">{cancel.error.message}</p>}
  </form>;
}
