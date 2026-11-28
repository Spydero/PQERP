export type Address = {
  legalName: string;
  address: string;
  city: string;
  pin: string;
};
export type Reg = {
  address?: Address;
  registration: string;
  state: string;
  unionTerritory: boolean;
};
export type Settings = {
  approvalReference?: string;
  registrations: Reg[];
  supplyTypes: string[];
  mode: string;
  basis: string;
  series: string;
  irp: string;
  rounding: string;
  cutover: string;
};
export type Setup = {
  profile: { jurisdiction: Settings } | null;
  codes: {
    id: string;
    code: string;
    classification: string;
    effective: string;
    rate: string;
    cess: string;
    treatment: string;
  }[];
};
export type Line = {
  classification: string | null;
  code: string | null;
  treatment: string | null;
  unit: string;
  sourceId: string;
  sku: string;
  description: string;
  quantity: number;
  unitPrice: string;
  taxable: string;
  tax: string;
  amount: string;
  components: { name: string; amount: string; rate: string }[];
};
export type Snapshot = {
  buyer?: Address & { state: string; gstin: string };
  seller: string;
  customer: string;
  order: string;
  basis: string;
  registration: Reg | null;
  place: string;
  tax: string;
  taxable: string;
  roundOff: string;
  amountDue: string;
  environment: string;
  registrationStatus: string;
  lines?: Line[];
  problems?: string[];
  originalCost: string;
  knownCost: string;
  variance: string;
  unmatched: string;
  unresolvedTax: string;
};
export function transferDestination(source: "Cash" | "Bank") {
  return source === "Cash" ? "Bank" : "Cash";
}

export type Doc = {
  approval?: {approved:boolean;soleOwner:boolean;canReview:boolean;decision:string}|null;
  review?: {decision:string;reason:string}|null;
  reconciliation?: {statementRef:string|null;cashRef:string;revision:number;at:string}|null;
  registrationState: string | null;
  irn: string | null;
  registrationResponse?: {
    qrImage?: string;
    AckNo: number;
    AckDt: string;
    SignedQRCode: string;
  };
  registrationPayload?: unknown;
  id: string;
  requestId: string;
  fingerprint: string;
  effective: string;
  kind: string;
  postedAt: string | null;
  reference: string;
  number: string | null;
  partyName: string | null;
  amount: string;
  outstanding: string | null;
  shipmentId: string | null;
  orderId: string | null;
  sourceId: string | null;
  resolvedAt: string | null;
  currency: string;
  snapshot: Snapshot;
  input: {
    buyer?: Address & { gstin: string; state: string };
    effective: string;
    place?: string;
    registration?: string;
    orderId?: string;
    customerTreatment?: string;
    basis?: string;
    reason?: string;
    allocations?: {sourceId:string;amount:string}[];
    account?: "Cash" | "Bank";
    amount?: string;
    lines?: {
      lineId: string;
      quantity: number;
      override?: string;
      reason?: string;
    }[];
  };
  lines: {
    id: string;
    sourceId: string;
    quantity: number;
    amount: string;
    evidence: Record<string, string>;
  }[];
  entries: { account: string; amount: string }[];
  events?: {
    id: string;
    at: string;
    action: string;
    changes?: { reason?: string; decision?: string };
    actor: { name: string };
  }[];
};
export type Flow = {
  opening: string;
  inflow: string;
  outflow: string;
  closing: string;
  balances: Record<string, string>;
  rows: {
    id: string;
    documentId: string;
    account: string;
    amount: string;
    document: { effective: string; kind: string; reference: string };
  }[];
};
