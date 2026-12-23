import { removeMember } from "../apps/api/src/modules/organization/models/organizations";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, after } from "node:test";
import { db } from "../apps/api/src/domain";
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

test("legacy custom assignments retain the recorded ID across renames and exclude unrelated events", async () => {
  const { accessHistory } = await import("../apps/api/src/modules/organization/models/access-history");
  const userId = randomUUID();
  const org = await db.organization.create({data:{
    name:"History fixture", currency:"INR", timezone:"UTC",
    members:{create:{role:"Owner", user:{create:{id:userId,name:"Owner",email:userId+"@example.test"}}}},
  }});
  const previousId = randomUUID();
  const event = {orgId:org.id, actorId:userId, target:userId};
  await db.audit.createMany({data:[
    {...event, action:"finance.access.member.assigned", changes:{
      before:{role:"Operator",accessRoleId:previousId},
      after:{role:"Historical buyer",accessRoleId:randomUUID()},
    }},
    {...event, action:"finance.access.role.saved", changes:{}},
  ]});
  const rows = await db.$transaction(tx => accessHistory({tx,orgId:org.id,userId,role:"Owner"}));
  assert.equal(rows.length,1);
  assert.equal(rows[0].previousRole,previousId);
  assert.equal(rows[0].nextRole,"Historical buyer");
});
