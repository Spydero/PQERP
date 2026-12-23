import { Prisma } from "@prisma/client";
import type { Context } from "../../../domain";

// These events identify the affected user by Audit.target. Older accepted
// invitations identified the invitation as target and the joining user as actor.
const actions = [
  "finance.access.member.assigned", "staff.created", "staff.activated", "staff.setup_reset", "member.role_changed",
  "admin.added", "operator.added", "admin.removed", "operator.removed", "invitation.accepted",
];
type HistoryRow = {
  id: string; at: Date; action: string; actorName: string; actorLogin: string;
  staffName: string | null; staffLogin: string; previousRole: string | null; nextRole: string | null;
};
export function accessHistory({ tx, orgId }: Context) {
  return tx.$queryRaw<HistoryRow[]>`
    SELECT a.id, a.at, a.action, actor.name AS "actorName",
      COALESCE(actor."staffCode", actor.email) AS "actorLogin",
      staff.name AS "staffName", COALESCE(staff."staffCode", staff.email, a.target) AS "staffLogin",
      CASE WHEN a.action = 'finance.access.member.assigned' THEN COALESCE(a.changes#>>'{before,name}', a.changes#>>'{before,accessRoleId}', a.changes#>>'{before,role}')
        WHEN a.changes->0->>'field' = 'Role' THEN NULLIF(a.changes->0->>'before', '') END AS "previousRole",
      CASE WHEN a.action = 'finance.access.member.assigned' THEN a.changes#>>'{after,role}'
        WHEN a.changes->0->>'field' = 'Role' THEN NULLIF(a.changes->0->>'after', '') END AS "nextRole"
    FROM "Audit" a
    JOIN "User" actor ON actor.id = a."actorId"
    LEFT JOIN "User" staff ON staff.id = CASE WHEN a.action = 'invitation.accepted' THEN a."actorId" ELSE a.target END
    WHERE a."orgId" = ${orgId} AND a.action IN (${Prisma.join(actions)})
    ORDER BY a.at DESC, a.id DESC`;
}
