// Finance allocations use the organisation currency at two decimal places.
export function allocationAmount(input: string) {
  const amount = input.replace(/^\./, "0.").replace(/\.$/, "");
  return /^\d{1,16}(?:\.\d{1,2})?$/.test(amount) ? amount : null;
}
export function minor(amount: string) {
  const parts = /^(\d+)(?:\.(\d{0,2}))?$/.exec(amount);
  if (!parts) return null;
  return BigInt(parts[1]) * 100n + BigInt((parts[2] ?? "").padEnd(2, "0"));
}
export function formatMinor(value: bigint) {
  const s = (value < 0n ? -value : value).toString().padStart(3, "0");
  return (value < 0n ? "-" : "") + s.slice(0, -2) + "." + s.slice(-2);
}
