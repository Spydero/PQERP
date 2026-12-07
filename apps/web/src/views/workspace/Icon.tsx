const paths = {
  Replenishment: "M3 7h16l-4-4m6 14H5l4 4M4 11v2m5-2v2m5-2v2m5-2v2",
  Inventory: "m12 3 9 5-9 5-9-5 9-5Zm-9 5v9l9 5 9-5V8m-9 5v9",
  Sales: "M3 7h18v13H3z M8 7V4h8v3 M3 12h18",
  Purchasing: "M4 4h3l2 11h10l2-8H8M10 19h1m6 0h1",
  Catalog: "M3 4h7v7H3z M14 4h7v7h-7z M3 15h7v6H3z M14 15h7v6h-7z",
  Receipts: "M5 3h14v18l-3-2-4 2-4-2-3 2V3Zm4 5h6m-6 4h6",
  Issues: "M4 14v6h16v-6M12 16V3m-5 5 5-5 5 5",
  Transfers: "M3 7h17l-4-4m5 14H4l4 4m12-14-4 4M4 17l4-4",
  Warehouses: "M3 21V9l9-6 9 6v12H3Zm4 0V11h10v10M7 15h10M7 18h10",
  Members: "M15 21v-2a5 5 0 0 0-10 0v2m5-9a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm7-8a4 4 0 0 1 0 8m1 3a5 5 0 0 1 3 5",
  Reports: "M3 3v17h18 M7 15v-4m5 4V6m5 9v-6",
  Billing: "M5 3h14v18l-3-2-4 2-4-2-3 2V3Zm4 5h6m-6 4h4",
  "Cash & Bank": "m2 8 10-5 10 5H2Zm3 3v6m5-6v6m4-6v6m5-6v6M3 21h18",
  "Cash Flow": "M3 5v15h18M6 15l5-6 4 3 6-7m-5 0h5v5",
  Valuation: "m3 8 9-5 9 5-9 5-9-5Zm0 4 9 5 9-5m-18 4 9 5 9-5",
  Access: "m12 3 8 3v5c0 5-3 8-8 10-5-2-8-5-8-10V6l8-3Zm-4 9 3 3 5-6",
  Back: "M20 12H4m6-6-6 6 6 6",
  Plus: "M12 5v14M5 12h14",
  Forward: "M4 12h16m-6-6 6 6-6 6",
  Down: "m6 9 6 6 6-6",
};
export type IconName = keyof typeof paths;
export function Icon({ name }: { name: IconName }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
