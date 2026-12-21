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
// Check the fields these panels need before caching a successful response.
// A missing list must never be treated as an empty one.
function validateRead(path: string, data: unknown) {
  const endpoint = path.split("?")[0];
  switch (endpoint) {
    case "finance/documents":
      if (!Array.isArray(data) || !data.every(doc =>
        doc?.id && typeof doc.effective === "string" && Array.isArray(doc.entries) &&
        (doc.outstanding === null || (typeof doc.outstanding === "string" &&
          /^-?\d+\.\d{2}$/.test(doc.outstanding)))
      )) throw new Error("The server returned an incomplete document list.");
      break;
    case "sales/orders":
      if (!Array.isArray(data) || !data.every(order =>
        order?.id && order.customer?.name && (!order.source || order.source.connection?.name)
      )) throw new Error("The server returned an incomplete sales order list.");
      break;
    case "purchasing/orders":
      if (!Array.isArray(data) || !data.every(order => order?.id && order.supplier?.name))
        throw new Error("The server returned an incomplete purchase order list.");
      break;
    case "inventory/stock": {
      const stock = data as Partial<Stock> | null;
      if (!Number.isFinite(stock?.onHand) || !Array.isArray(stock?.movements) ||
          !stock.movements.every(m => m?.id && (!m.entryId || m.entry?.kind)) ||
          (stock.reserved !== undefined && !Number.isFinite(stock.available)))
        throw new Error("The server returned incomplete stock details.");
      break;
    }
    case "inventory/reports/position":
    case "inventory/reports/below-minimum": {
      const report = data as { rows?: unknown; totals?: { count?: number } } | null;
      if (!Array.isArray(report?.rows) || !Number.isFinite(report.totals?.count) ||
          !report.rows.every(row => row?.cells && Array.isArray(row.sources) && row.sources[0]?.skuId))
        throw new Error("The server returned an incomplete stock report.");
      break;
    }
  }
}

export function useRead<T>(path: string, org = "", enabled = true, refetchInterval: number | false = false) {
  return useQuery({
    queryKey: [org, path],
    queryFn: async () => {
      const value = await api<T>(path, org);
      validateRead(path, value);
      return value;
    },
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
    onSuccess: async (value, write) => {
      // An initial read started before the write can still resolve with stale rows.
      if (write.path === "inventory/reports/minimum") {
        await cache.cancelQueries({
          queryKey: [org],
          fetchStatus: "fetching",
          predicate: ({ queryKey }) =>
            typeof queryKey[1] === "string" &&
            /^inventory\/reports\/(position|below-minimum)(?:[/?]|$)/.test(queryKey[1]),
        });
      }
      await cache.invalidateQueries({ queryKey: [org] });
      done?.(value);
    },
  });
}
export function fields(form: HTMLFormElement) {
  return Object.fromEntries(new FormData(form)) as Record<string, string>;
}
