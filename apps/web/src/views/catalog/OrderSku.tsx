import { useState } from "react";
import type { Sku } from "../../lib/api";

export function OrderSku({ items, name }: { items: Sku[]; name: string }) {
  const [selected, select] = useState("");
  const sku = items.find((item) => item.id === selected);
  return (
    <div className="field">
      <label>
        SKU
        <select
          name={name}
          required
          value={selected}
          onChange={(e) => select(e.target.value)}
          aria-describedby={sku ? name + "-identity" : undefined}
        >
          <option value="" disabled>
            Select a SKU
          </option>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.code} · {item.product.name}
            </option>
          ))}
        </select>
      </label>
      {sku && (
        <small id={name + "-identity"} className="sku-identity">
          {sku.code} · {sku.product.name}
        </small>
      )}
    </div>
  );
}
