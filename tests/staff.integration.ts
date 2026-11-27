import { removeMember } from "../apps/api/src/modules/organization/models/organizations";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, after } from "node:test";
import { db } from "../apps/api/src/http";
import { activate, create, reset } from "../apps/api/src/modules/organization/models/staff";
after(()=>db.$disconnect());
test("staff setup expires, rotates and grants a credential once; removal preserves actor history",async()=>{
  const ownerId=randomUUID(), staffCode=randomUUID();
  const org=await db.organization.create({data:{name:"Staff checks",currency:"INR",timezone:"UTC",members:{create:{role:"Owner",user:{create:{id:ownerId,name:"Owner",email:ownerId+"@example.test"}}}}}});
  const manager={orgId:org.id,userId:ownerId,role:"Owner" as const};
  const first=await db.$transaction(tx=>create({...manager,tx},{staffCode,name:"Employee",role:"Admin"}));
  const finish=(code:string)=>activate({staffCode,code,password:randomUUID()});
  await db.user.update({where:{id:first.id},data:{setupExpiresAt:new Date(0)}});
  await assert.rejects(finish(first.code),/expired/);
  const second=await db.$transaction(tx=>reset({...manager,tx},first.id));
  await assert.rejects(finish(first.code),/Invalid/);
  const results=await Promise.allSettled([finish(second.code),finish(second.code)]);
  assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
  await db.$transaction(tx=>removeMember({...manager,tx},first.id));
  await assert.rejects(
    db.$transaction(tx => create({...manager, tx}, {staffCode, name:"Employee", role:"Admin"})),
    /Choose a different staff login/,
  );
  assert.equal(await db.account.count({where:{userId:first.id}}),0);
  assert.equal(await db.audit.count({where:{actorId:first.id,action:"staff.activated"}}),1);
});
