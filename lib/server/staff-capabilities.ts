import "server-only";
import { getDatabase, transaction } from "./database.ts";
import { HttpError } from "./http.ts";
import { staffEmail } from "../../features/admin/schema.ts";

export const staffModules = {
  accounts: {column:"account_role", command:"account-role", roles:{manager:["read","manage"], security:["read","manage","security_read","revoke_sessions","require_password_reset","audit_read"], email:["read","email_read","send_password_reset","resend_verification","verify_email"], lifecycle:["read","read_lifecycle","retention_read","suspend","reactivate","soft_delete","recover"], activity_viewer:["read","activity_read"], activity_operator:["read","activity_read","activity_detail","operations_read"]}},
  operations: {column:"operations_role", command:"operations-role", roles:{
    agent:["read","edit"], manager:["read","edit","manage","report"],
  }},
  insights: {column:"publishing_role", command:"publishing-role", roles:{
    writer:["read","edit"], editor:["read","edit","publish"], administrator:["read","edit","publish","manage"],
  }},
  products: {column:"product_role", command:"product-role", roles:{
    editor:["read","edit"], publisher:["read","edit","publish","manage"],
  }},
  internhub: {column:"recruitment_role", command:"recruitment-role", roles:{
    reviewer:["read","edit","documents"], manager:["read","edit","manage","report","documents"],
  }},
  connect: {column:"connect_role", command:"connect-role", roles:{
    viewer:["read"], reviewer:["read","edit"], manager:["read","edit","manage","report","documents"],
  }},
} as const;

export type StaffModule = keyof typeof staffModules;
type Role<M extends StaffModule> = keyof typeof staffModules[M]["roles"] & string;
type Capability = "read"|"edit"|"manage"|"report"|"publish"|"documents"|"security_read"|"revoke_sessions"|"require_password_reset"|"audit_read"|"email_read"|"send_password_reset"|"resend_verification"|"verify_email"|"read_lifecycle"|"retention_read"|"suspend"|"reactivate"|"soft_delete"|"recover"|"activity_read"|"activity_detail"|"operations_read";
export function capabilityAllowed(module: StaffModule, role: string|null, capability: Capability) {
  const roles: Readonly<Record<string, readonly string[]>> = staffModules[module].roles;
  return Boolean(role && Object.hasOwn(roles,role) && roles[role].includes(capability));
}
export async function staffRole<M extends StaffModule>(module: M, staffId: string): Promise<Role<M>|null> {
  const def = staffModules[module];
  const { rows:[row] } = await getDatabase().query<{role:string|null}>(`
    SELECT ${def.column} AS role FROM palonex_private.admin_staff WHERE user_id=$1 AND enabled`,[staffId]);
  return row?.role && Object.hasOwn(def.roles,row.role) ? row.role as Role<M> : null;
}
export async function canStaff(staffId: string,module: StaffModule,capability: Capability) {
  return capabilityAllowed(module,await staffRole(module,staffId),capability);
}
export function roleModule(command: string|undefined) {
  return (Object.keys(staffModules) as StaffModule[]).find(module=>staffModules[module].command===command);
}
export async function setStaffRole(pool: ReturnType<typeof getDatabase>,module: StaffModule,email: string,role: string|null) {
  const def = staffModules[module];
  if (role!==null && !Object.hasOwn(def.roles,role)) throw new HttpError(400,"Invalid staff role.");
  await transaction(async client=>{
    const {rows:[target]} = await client.query<{user_id:string;role:string|null}>(`
      SELECT s.user_id,s.${def.column} AS role FROM palonex_private.admin_staff s
      JOIN palonex_private.admin_user u ON s.user_id=u.id
      WHERE lower(u.email)=lower($1) AND s.enabled FOR UPDATE OF s`,[staffEmail.parse(email)]);
    if (!target) throw new HttpError(404,"Enabled staff account not found.");
    if (target.role===role) return;
    await client.query(`UPDATE palonex_private.admin_staff SET ${def.column}=$2 WHERE user_id=$1`,[target.user_id,role]);
    await client.query(`INSERT INTO palonex_private.staff_access_audit
      (target_id,module,action,previous_role,next_role) VALUES ($1,$2,'role_changed',$3,$4)`,[target.user_id,module,target.role,role]);
  },pool);
}
