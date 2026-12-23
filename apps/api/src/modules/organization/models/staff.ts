import { randomUUID, randomBytes, createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { type Context, db, label, Problem } from "../../../domain";
import { audit } from "../../finance/models/ledger";
import { assignableRole } from "./organizations";

const staffCode = z.string().trim().toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._-]{2,39}$/, "Use 3–40 letters, digits, dots, underscores or hyphens.")
  .refine(code => z.email().safeParse(code + "@staff.invalid").success, "Check the punctuation in the staff login.");
export const input = z.object({ name: label, staffCode, role: assignableRole.default("Operator"), accessRoleId: label.optional() });
export const activation = z.object({ staffCode, code: z.string().min(1).max(128), password: z.string().min(8).max(128) });
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
function setup() {
  const code = randomBytes(18).toString("base64url");
  return { code, data: { setupDigest: digest(code), setupExpiresAt: new Date(Date.now() + 24 * 3600000) } };
}
export async function create(ctx: Context, data: z.infer<typeof input>) {
  const { tx, orgId, userId, role } = ctx;
  if (role !== "Owner" && data.role !== "Operator") throw new Problem(403, "Only Owners can create Admins.");
  if (data.accessRoleId && role !== "Owner") throw new Problem(403, "Only Owners can assign custom roles.");
  if (data.accessRoleId && data.role !== "Operator") throw new Problem(422, "Choose one role for this account.");
  const customRole = data.accessRoleId
    ? await tx.accessRole.findUniqueOrThrow({ where: { orgId_id: { orgId, id: data.accessRoleId } }, select: { id: true, name: true } })
    : null;
  const {code, data: secret} = setup();
  const id = randomUUID();
  try {
    await tx.user.create({ data: { id, email: data.staffCode + "@staff.invalid",
      name: data.name, staffCode: data.staffCode, ...secret, memberships: { create: {orgId, role:data.role, accessRoleId: customRole?.id} } } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" &&
        Array.isArray(error.meta?.target) && error.meta.target.some(field => field === "staffCode" || field === "email")) {
      throw new Problem(409, "Choose a different staff login. Existing and previously removed accounts reserve their logins. You can reuse the staff name.");
    }
    throw error;
  }
  await tx.audit.create({data:{orgId, actorId:userId, target:id, action:"staff.created", changes:[{field:"Role",before:"",after:customRole?.name ?? data.role}]}});
  if (customRole) await audit(ctx, id, "access.member.assigned", {
    before: null, after: { role: customRole.name, accessRoleId: customRole.id },
  });
  return { id, staffCode: data.staffCode, code };
}
export async function reset({tx, orgId, role, userId}: Context, id: string) {
  const [member] = await tx.$queryRaw<{role:string;accessRoleId:string|null}[]>`SELECT role, "accessRoleId" FROM "Member" WHERE "orgId"=${orgId} AND "userId"=${id} FOR UPDATE`;
  if (!member || member.role === "Owner" || (role !== "Owner" && (member.role !== "Operator" || member.accessRoleId))) throw new Problem(403, "Access denied.");
  const user = await tx.user.findUniqueOrThrow({where:{id}});
  if (!user.staffCode) throw new Problem(409, "This member uses a personal login.");
  const {code, data} = setup();
  await tx.user.update({where:{id},data});
  await tx.account.deleteMany({where:{userId:id,providerId:"credential"}});
  await tx.session.deleteMany({where:{userId:id}});
  await tx.audit.create({data:{orgId,actorId:userId,target:id,action:"staff.setup_reset"}});
  return {id, staffCode:user.staffCode, code};
}
export async function activate({ staffCode, code, password }: z.infer<typeof activation>) {
  return db.$transaction(async tx => {
    const invalid = () => new Problem(400, "Invalid or expired setup code.");
    const user = await tx.user.findFirst({where:{staffCode,setupDigest:digest(code)},select:{id:true}});
    if (!user) throw invalid();
    const [member] = await tx.$queryRaw<{orgId:string}[]>`SELECT "orgId" FROM "Member" WHERE "userId"=${user.id} FOR SHARE`;
    if (!member) throw invalid();
    const used = await tx.user.updateMany({where:{id:user.id,setupDigest:digest(code),setupExpiresAt:{gt:new Date()}},data:{setupDigest:null,setupExpiresAt:null}});
    if (!used.count) throw invalid();
    await tx.account.create({data:{id:randomUUID(),accountId:user.id,userId:user.id,providerId:"credential",password:await hashPassword(password)}});
    await tx.audit.create({data:{orgId:member.orgId,actorId:user.id,target:user.id,action:"staff.activated"}});
    return { staffCode };
  });
}
