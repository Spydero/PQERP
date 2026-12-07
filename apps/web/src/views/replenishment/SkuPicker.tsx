import { useEffect, useId, useState } from "react";
import type { Sku } from "../../lib/api";

function rank(item: Sku, query: string) {
  const code = item.code.toLowerCase();
  if (code === query) return 0;
  if (code.startsWith(query)) return 1;
  if (code.includes(query)) return 2;
  return item.product.name.toLowerCase().includes(query) ? 3 : 4;
}

export function SkuPicker({
  items,
  selected,
  choose,
}: {
  items: Sku[];
  selected: string;
  choose: (id: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [active, setActive] = useState(-1);
  const query = text.trim().toLowerCase();
  const current = items.find((item) => item.id === selected);
  const label = (item: Sku) =>
    item.code.trim().toLowerCase() === item.product.name.trim().toLowerCase()
      ? item.code
      : item.code + " · " + item.product.name;
  const applied = selected
    ? current
      ? label(current)
      : "Selected SKU unavailable"
    : "All SKUs";
  const matches = items
    .map((item) => ({ item, rank: rank(item, query) }))
    .filter((hit) => hit.rank < 4)
    .sort((a, b) => a.rank - b.rank || a.item.code.localeCompare(b.item.code));
  const options = matches.map(({ item }) => ({
    id: item.id,
    label: label(item),
  }));
  if (!query) options.unshift({ id: "", label: "All SKUs" });
  function close() {
    setOpen(false);
    setText("");
    setActive(-1);
  }
  function select(value: string) {
    choose(value);
    close();
  }
  useEffect(() => {
    if (open && active >= 0)
      document
        .getElementById(id + "-" + active)
        ?.scrollIntoView({ block: "nearest" });
  }, [id, active, open]);
  return (
    <div
      className="rp-picker"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <label htmlFor={id}>Search SKU or product</label>
      <input
        id={id}
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={id + "-list"}
        aria-describedby={id + "-current"}
        aria-activedescendant={
          open && options[active] ? id + "-" + active : undefined
        }
        placeholder="Type a code or product name"
        value={text}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape") {
            e.preventDefault();
            close();
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            setActive(
              e.key === "ArrowDown"
                ? Math.min(active + 1, options.length - 1)
                : active < 0
                  ? options.length - 1
                  : Math.max(0, active - 1),
            );
          }
          if (e.key === "Enter" && open) {
            e.preventDefault();
            const option = options[active < 0 ? 0 : active];
            if (option) select(option.id);
          }
        }}
      />
      <div className={selected ? "rp-applied rp-selected" : "rp-applied"} id={id + "-current"} aria-live="polite">
        <span>
          Showing <strong>{applied}</strong>
        </span>
        {selected && (
          <button
            type="button"
            className="secondary"
            onClick={() => select("")}
          >
            All SKUs
          </button>
        )}
      </div>
      <div className="rp-options" hidden={!open}>
        <div role="listbox" id={id + "-list"} aria-label="Matching SKUs">
          {options.map((o, i) => (
            <div
              key={o.id}
              id={id + "-" + i}
              role="option"
              aria-selected={selected === o.id}
              data-active={active === i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => select(o.id)}
            >
              {o.label}
            </div>
          ))}
        </div>
        {!options.length && <p role="status">No matching products</p>}
      </div>
    </div>
  );
}
