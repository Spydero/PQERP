import { useRead } from "../../lib/api";
export function LinkedFinance({
  org,
  id,
  open,
}: {
  org: string;
  id: string;
  open: (id: string) => void;
}) {
  const docs = useRead<
    { id: string; reference: string; number: string | null; kind: string }[]
  >("finance/linked/" + id, org);
  if (!docs.data?.length) return null;
  return (
    <section className="panel">
      <h2>Linked billing documents</h2>
      {docs.data.map((d) => (
        <button key={d.id} className="link" onClick={() => open(d.id)}>
          {d.kind} · {d.number ?? d.reference}
        </button>
      ))}
    </section>
  );
}
