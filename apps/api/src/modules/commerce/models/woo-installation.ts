import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { lookup } from "node:dns/promises";
import { get } from "node:https";
import ipaddr from "ipaddr.js";
import { z } from "zod";
import type { CommerceConnection } from "@prisma/client";
import { Problem, type Context } from "../../../domain";

export const config = z.object({
  url: z.url({ protocol: /^https$/ }).max(2048).refine(value => {
    const url = new URL(value);
    return !url.username && !url.password && !url.search && !url.hash;
  }, "Enter the HTTPS store address without credentials, query or fragment."),
  key: z.string().trim().regex(/^ck_[a-f0-9]{40}$/, "Enter the WooCommerce consumer key."),
  secret: z.string().trim().regex(/^cs_[a-f0-9]{40}$/, "Enter the WooCommerce consumer secret."),
  comparableWarehouseId: z.string().min(1).optional(),
});
type Store = Pick<CommerceConnection, "id" | "orgId">;
function encryptionKey(c: Store) {
  return createHmac("sha256", process.env.BETTER_AUTH_SECRET!)
    .update("pqerp-woo-read-v1:" + c.orgId + ":" + c.id).digest();
}
export function sealInstallation(c: Store, cfg: z.infer<typeof config>) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(c), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(cfg)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
export function readInstallation(c: CommerceConnection) {
  if (!c.wooReadAccess || c.kind !== "WooCommerce") return;
  const bytes = Buffer.from(c.wooReadAccess, "base64");
  const cipher = createDecipheriv("aes-256-gcm", encryptionKey(c), bytes.subarray(0,12));
  cipher.setAuthTag(bytes.subarray(12,28));
  return config.parse(JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString()));
}

// Resolve once per request. Pin the validated address while verifying TLS against the store hostname.
export const wooTransport = {
  async read(url: URL, cfg: z.infer<typeof config>): Promise<Response> {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    // The local verification API can trust a single loopback fixture certificate.
    const fixtureCert = process.env.NODE_ENV !== "production" && url.origin === "https://127.0.0.1:8447"
      ? process.env.PQERP_FIELDSTONE_TEST_CERT : undefined;
    const addresses = await lookup(host, { all: true });
    if (!addresses.length || (!fixtureCert && addresses.some(a => ipaddr.process(a.address).range() !== "unicast")))
      throw new Problem(422, "Use a publicly reachable HTTPS store address.");
    const ca = fixtureCert ? await readFile(fixtureCert) : undefined;
    const address = addresses[0];
    return new Promise((resolve, reject) => {
      const request = get(url, {
        agent: false, family: address.family, ca, rejectUnauthorized: true,
        lookup: (_host, _options, callback) => callback(null, address.address, address.family),
        signal: AbortSignal.timeout(12000),
        headers: { Authorization: "Basic " + Buffer.from(cfg.key + ":" + cfg.secret).toString("base64") },
      }, res => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("error", reject);
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 16 * 1024 * 1024) request.destroy(new Error("WooCommerce response too large"));
          else chunks.push(chunk);
        });
        res.on("end", () => resolve(new Response([204,205,304].includes(res.statusCode ?? 0) ? null : Buffer.concat(chunks).toString(), {
          status: res.statusCode ?? 502,
          headers: res.headers["x-wp-totalpages"] ? { "x-wp-totalpages": String(res.headers["x-wp-totalpages"]) } : {},
        })));
      });
      request.on("error", reject);
    });
  },
};

export async function saveReadAccess({tx, orgId, userId}: Pick<Context,"tx"|"orgId"|"userId">, c: CommerceConnection, body: unknown) {
    if (c.kind !== "WooCommerce") throw new Problem(422, "Select a WooCommerce connection.");
    const cfg = config.parse(body);
    cfg.url = new URL(cfg.url).href.replace(/\/$/, "");
    if (c.wooReadAccess && readInstallation(c)?.url !== cfg.url)
      throw new Problem(409, "Create a separate connection for a different store.");
    if (cfg.comparableWarehouseId && !await tx.warehouse.count({where:{orgId,id:cfg.comparableWarehouseId,active:true}}))
      throw new Problem(422, "Choose an active warehouse.");
    try {
      await Promise.all(["orders","products"].map(async resource => {
        const response = await wooTransport.read(new URL(cfg.url + "/wp-json/wc/v3/" + resource + "?per_page=1&_fields=id"), cfg);
        if (!response.ok || !Array.isArray(await response.json()))
          throw new Problem(422, "Could not read WooCommerce " + resource + ". Check the store URL and key permissions.");
      }));
    } catch (error) {
      if (error instanceof Problem) throw error;
      throw new Problem(422, "Could not reach the HTTPS store. Check the address and TLS certificate.");
    }
    await tx.commerceConnection.update({where:{id:c.id},data:{wooReadAccess:sealInstallation(c,cfg)}});
    await tx.audit.create({data:{orgId,actorId:userId,target:c.id,action:"commerce.read-access-saved"}});
}
