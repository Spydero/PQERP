import type { RequestHandler } from "express";
import { Problem, label } from "../../../http";
import { receiveDelivery } from "../models/webhooks";

export const receive: RequestHandler = async (req, res) => {
  if (!Buffer.isBuffer(req.body)) throw new Problem(415, "JSON body required.");
  const result = await receiveDelivery(label.parse(req.params.id), {
    body: req.body,
    form: Boolean(req.is("application/x-www-form-urlencoded")),
    shopifySignature: req.get("X-Shopify-Hmac-Sha256"),
    wooSignature: req.get("X-WC-Webhook-Signature"),
    customSignature: req.get("X-PQERP-Signature"),
    shopDomain: req.get("X-Shopify-Shop-Domain"),
    wooTopic: req.get("X-WC-Webhook-Topic"),
    shopifyTopic: req.get("X-Shopify-Topic"),
    eventId: req.get("X-Shopify-Event-Id"),
  });
  if (result.kind === "ping") res.sendStatus(200);
  else res.status(202).json({ receipt: result.receipt });
};
