import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
export type Warehouse = { id: string; name: string; active: boolean };
export type Org = {
  id: string;
  name: string;
  currency: string;
  timezone: string;
  warehouses: Warehouse[];
};
export type Membership = { accessRole?: {id:string;name:string;rights:string[];revision:number}|null; role: "Owner" | "Admin" | "Operator"; organization: Org };
export type Sku = {
  id: string;
  code: string;
  unit: string;
  product: { name: string };
};
export type Receipt = {
  purchase: {orderId:string;lineId:string;line:{position:number};deliveryId:string;delivery:{reference:string}} | null;
  id: string;
  warehouseId: string;
  skuId: string;
  sku: Sku;
  quantity: number;
  unit: string;
  cost: string;
  currency: string;
  received: string;
  reference: string;
  cancelledAt: string | null;
  postedAt: string | null;
  revision: number;
  movement: { id: string; quantity: number } | null;
  events: {
    changes: { field: string; before: string; after: string }[] | null;
    id: string;
    action: string;
    at: string;
    actor: { name: string };
  }[];
};
export const issueReasons = {
  CUSTOMER_SHIPMENT: "Customer shipment",
  DISPLAY_SAMPLE: "Display / sample",
  INTERNAL_USE: "Internal use",
  OTHER: "Other",
};
export type IssueReason = keyof typeof issueReasons;
export type Issue = Pick<Receipt,
  "id" | "skuId" | "sku" | "warehouseId" | "quantity" | "unit" |
  "postedAt" | "cancelledAt" | "revision" | "events" | "movement"
> & {
  warehouse: Warehouse;
  issued: string;
  shipment?: {orderId:string;line:{position:number;order:{reference:string}}} | null;
  reason: IssueReason;
  note: string;
};
export type Transfer = Pick<Receipt,
  "id" | "skuId" | "sku" | "quantity" | "unit" | "postedAt" | "cancelledAt" | "revision" | "events"
> & {
  sourceId: string;
  destinationId: string;
  source: Warehouse;
  destination: Warehouse;
  transferred: string;
};
export type Stock = {
  onHand: number;
  held?:number;
  reserved?:number;
  available?:number;
  movements: {
    id: string;
    entryId: string | null;
    entry: { kind: string; reason: string; returnId?:string|null } | null;
    originalId: string | null;
    reversal: { entryId: string } | null;
    transferId: string | null;
    receiptId: string | null;
    issueId: string | null;
    effectiveDate: string;
    quantity: number;
    receipt: { reference: string } | null;
    issue: { reason: IssueReason } | null;
  }[];
};
export async function api<T>(
  path: string,
  org = "",
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch("/api/" + path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    signal: method === "GET" ? AbortSignal.timeout(15000) : undefined,
    headers: {
      "Content-Type": "application/json",
      ...(org ? { "X-Organization": org } : {}),
    },
    ...(method !== "GET" ? { body: JSON.stringify(body ?? {}) } : {}),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.message || (response.status >= 500
      ? `Service unavailable (${response.status}).`
      : `Request failed (${response.status}).`));
  }
  return response.json();
}
export function useRead<T>(path: string, org = "", enabled = true, refetchInterval: number | false = false) {
  return useQuery({
    queryKey: [org, path],
    queryFn: () => api<T>(path, org),
    enabled,
    refetchInterval,
    retry: false,
  });
}
type Write = { path: string; method?: string; body?: unknown };
export function useWrite<T = unknown>(org = "", done?: (value: T) => void) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method = "POST", body }: Write) =>
      api<T>(path, org, method, body),
    onSuccess: async (value) => {
      await cache.invalidateQueries({ queryKey: [org] });
      done?.(value);
    },
  });
}
export function fields(form: HTMLFormElement) {
  return Object.fromEntries(new FormData(form)) as Record<string, string>;
}
