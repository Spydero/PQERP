import { fields, useWrite, type Sku } from "../../lib/api";
export function Catalog({
  org,
  items,
  open,
}: {
  org: string;
  items: Sku[];
  open: (id: string) => void;
}) {
  const save = useWrite<Sku>(org, (v) => open(v.id));
  return (
    <>
      <h1>Catalog</h1>
      <section className="panel">
        <h2>Create SKU</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate({
              path: "catalog/skus",
              body: fields(e.currentTarget),
            });
          }}
        >
          <div className="grid">
            <label>
              Product name
              <input name="name" required />
            </label>
            <label>
              SKU code
              <input name="code" required />
            </label>
          </div>
          <label>
            Base unit
            <input value="each" readOnly />
          </label>
          <button disabled={save.isPending}>Create SKU</button>
        </form>
        <p role="alert">{save.error?.message}</p>
      </section>
      <section className="panel">
        <h2>Products</h2>
        {items.length ? (
          items.map((s) => (
            <div className="row" key={s.id}>
              <span>{s.product.name}</span>
              <button className="link" onClick={() => open(s.id)}>
                {s.code}
              </button>
            </div>
          ))
        ) : (
          <p>No SKUs yet.</p>
        )}
      </section>
    </>
  );
}
