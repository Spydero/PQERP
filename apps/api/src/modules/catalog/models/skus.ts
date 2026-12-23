import { z } from "zod";
import { label, type Context } from "../../../domain";
export const skuInput = z.object({ name: label, code: label.toUpperCase() });
export function list({ tx, orgId }: Context) {
  return tx.sku.findMany({
    where: { orgId },
    include: { product: true },
    orderBy: { code: "asc" },
  });
}
export async function create(
  { tx, orgId, userId }: Context,
  input: z.infer<typeof skuInput>,
) {
  const product = await tx.product.create({
    data: { orgId, name: input.name },
  });
  const sku = await tx.sku.create({
    data: { orgId, productId: product.id, code: input.code },
  });
  await tx.audit.create({
    data: { orgId, actorId: userId, action: "sku.created", target: sku.id },
  });
  return sku;
}
