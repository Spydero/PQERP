import { scoped, label } from "../../../http";
import {
  receiptEvidence,
  linkedDocuments,
  creditReturns,
} from "../models/evidence";
import { register, confirmAbsent } from "../models/registration";
import { z } from "zod";
import { reconcile, reviewDraft } from "../models/controls";
import { document, profile, taxCode } from "../models/input";
import {
  attemptDispatch,
  post,
  prepare,
  resolveDispatch,
} from "../models/posting";
import {
  valuation,
  selection,
  finalisation,
  portionImpact,
} from "../../valuation/models/report";
import * as setup from "../models/setup";
import * as documents from "../models/documents";

export const preview = scoped("valuationView", (ctx, r) =>
  valuation(ctx, selection.parse(r.query)),
);
export const impact = scoped("valuationView", (ctx, r) =>
  portionImpact(ctx, selection.parse(r.query), label.parse(r.params.id)),
);
export const exportValuation = scoped("valuationView", (ctx, r) =>
  valuation(ctx, selection.parse(r.query)),
);
export const close = scoped("valuationClose", (ctx, r) => {
  const input = finalisation.parse(r.body);
  return valuation(ctx, input, input.version);
});
export const linked = scoped("view", (c, r) =>
  linkedDocuments(c, label.parse(r.params.id)),
);
export const receipts = scoped("view", receiptEvidence);
export const readSetup = scoped("view", setup.read);
export const saveSetup = scoped("financePost", (ctx, r) =>
  setup.save(ctx, profile.parse(r.body)),
);
export const addCode = scoped("financePost", (ctx, r) =>
  setup.addCode(ctx, taxCode.parse(r.body)),
);
export const classify = scoped("financePost", (ctx, r) =>
  setup.classify(ctx, r.params.id, r.body),
);
export const list = scoped("view", documents.list, 30000);
export const read = scoped("view", (ctx, r) =>
  documents.read(ctx, label.parse(r.params.id)),
);
export const create = scoped("draft", (c, r) =>
  prepare(c, document.parse(r.body)),
);
export const update = scoped("draft", (c, r) =>
  prepare(
    c,
    document.parse(r.body),
    label.parse(r.params.id),
    label.optional().parse(r.body.expectedFingerprint),
  ),
);
export const postDocument = scoped(
  "receiptPost",
  (c, r) => post(c, label.parse(r.params.id), label.parse(r.body.fingerprint)),
  30000,
);
export const registration = scoped("financePost", (c, r) =>
  register(
    c,
    label.parse(r.params.id),
    z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional()
      .parse(r.body.irn),
  ),
);
export const dispatch = scoped(
  "post",
  (c, r) =>
    attemptDispatch(
      c,
      label.parse(r.params.id),
      z.iso.date().optional().parse(r.body.effective),
    ),
  30000,
);
export const resolve = scoped("financePost", (c, r) =>
  resolveDispatch(c, label.parse(r.params.id), label.parse(r.body.reason)),
);
export const flow = scoped("view", (ctx, r) =>
  documents.flow(ctx, documents.rangeInput.parse(r.query)),
);
export const absent = scoped("financePost", (c, r) =>
  confirmAbsent(c, label.parse(r.params.id), label.parse(r.body.reference)),
);
export const returns = scoped("view", (c, r) =>
  creditReturns(c, label.parse(r.params.id)),
);
export const review = scoped("financePost", (ctx, r) =>
  reviewDraft(ctx, label.parse(r.params.id), r.body),
);
export const reconciliation = scoped("reconcile", (ctx, r) =>
  reconcile(ctx, label.parse(r.params.id), r.body),
);
