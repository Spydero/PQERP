import { useState } from "react";
import { useRead, useWrite } from "../../lib/api";

type Result = {
  configured: boolean;
  from: string;
  through?: string;
  lastSuccess?: string;
  phase?: string;
  page?: number;
  failure?: string;
  history: {
    finished: string;
    observations: {
      kind: string;
      external: string;
      observed: string;
      facts: string[] | string;
    }[];
  }[];
  findings: {
    external: string;
    detail: string;
    intakeId?: string;
    draftId?: string;
  }[];
};
// Scan history retains the original finding text from the worker.
function describeFinding(detail: string) {
  return detail.replace(/^(Line .+ · .+) · store (\d+) · ERP (\d+)$/, "$1 · WooCommerce quantity $2 · PQERP quantity after cancellations $3");
}
const date = (value: string) => new Date(value).toLocaleString();
export function StoreComparison({
  org,
  id,
  enabled,
  admin,
  review,
  recover,
  open,
}: {
  org: string;
  id: string;
  enabled: boolean;
  admin: boolean;
  review: (id: string) => void;
  recover?: () => void;
  open: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const path = "sales/intake/" + id + "/comparison";
  const query = useRead<Result>(path, org, expanded, expanded ? 5000 : false);
  const run = useWrite(org, () => void query.refetch());
  const data = query.data;
  return (
    <details onToggle={(e) => setExpanded(e.currentTarget.open)}>
      <summary>Compare WooCommerce orders</summary>
      {query.error && <p role="alert">{query.error.message}</p>}
      {query.isLoading && <p>Loading comparison…</p>}
      {data && (
        <>
          {!data.configured && (
            <p>
              Optional store scans require a WooCommerce Read key configured for
              this connection. Open Connection settings to test and save the key.
            </p>
          )}
          <p>
            Orders created since {date(data.from)}
            {data.through ? " through " + date(data.through) : ""}.
          </p>
          <p>
            Last successful scan ·{" "}
            {data.lastSuccess ? date(data.lastSuccess) : "None yet"}
          </p>
          {data.phase && data.phase !== "done" && (
            <p role="status">
              Scanning {data.phase}, page {data.page}.
            </p>
          )}
          {data.failure && (
            <p role="alert">{data.failure} The scan will retry this page.</p>
          )}
          {admin && data.configured && (
            <button
              className="secondary"
              disabled={
                !enabled ||
                run.isPending ||
                Boolean(data.phase && data.phase !== "done" && !data.failure)
              }
              onClick={() => run.mutate({ path, body: {} })}
            >
              Scan now
            </button>
          )}
          {run.error && <p role="alert">{run.error.message}</p>}
          {data.lastSuccess &&
            (data.findings.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Store order</th>
                    <th>Difference</th>
                    <th>Review</th>
                  </tr>
                </thead>
                <tbody>
                  {data.findings.map((f, i) => (
                    <tr key={f.external + "-" + i}>
                      <td>#{f.external}</td>
                      <td>{describeFinding(f.detail)}</td>
                      <td>
                        {f.draftId ? (
                          <button
                            className="link"
                            onClick={() => open(f.draftId!)}
                          >
                            Open sales order
                          </button>
                        ) : f.intakeId ? (
                          <button
                            className="link"
                            onClick={() => review(f.intakeId!)}
                          >
                            Review delivery
                          </button>
                        ) : (
                          recover && (
                            <button className="link" onClick={recover}>
                              Open recovery
                            </button>
                          )
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p>No differences in the completed scan.</p>
            ))}
          {data.history.length > 0 && (
            <details>
              <summary>Scan history</summary>
              {data.history.map((h) => (
                <div key={h.finished}>
                  <strong>{date(h.finished)}</strong>
                  {h.observations.length ? (
                    h.observations.map((o) => (
                      <p key={o.kind + o.external}>
                        {o.kind === "failure"
                          ? "Read failed · " + date(o.observed)
                          : "Order #" + o.external}{" "}
                        ·{" "}
                        {Array.isArray(o.facts) ? o.facts.map(describeFinding).join(" · ") : o.facts}
                      </p>
                    ))
                  ) : (
                    <p>No differences at completion.</p>
                  )}
                </div>
              ))}
            </details>
          )}
        </>
      )}
    </details>
  );
}
