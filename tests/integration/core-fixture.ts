import { randomUUID } from "node:crypto";
import type { Pool } from "pg";

export async function setupCoreFixture(pool: Pool) {
  const owner=randomUUID(), other=randomUUID(), staff=randomUUID(), resource=randomUUID(), slug=`core-${owner}`;
  const staffEmail=`${staff}@example.test`;
  for (const id of [owner,other]) await pool.query(`INSERT INTO palonex_private.identity_user
    (id,name,email,"emailVerified","createdAt","updatedAt","consentVersion","consentedAt")
    VALUES ($1,'Fixture public',$2,true,now(),now(),'fixture',now())`,[id,`${id}@example.test`]);
  await pool.query(`INSERT INTO palonex_private.admin_user (id,name,email,"emailVerified","createdAt","updatedAt")
    VALUES($1,'Fixture staff',$2,true,now(),now())`,[staff,staffEmail]);
  await pool.query("INSERT INTO palonex_private.admin_staff(user_id) VALUES($1)",[staff]);
  await pool.query(`INSERT INTO palonex_private.intern_opportunity
    (slug,title,department,description,responsibilities,skills,eligibility,duration,arrangement,opens_at,closes_at)
    VALUES($1,'Fixture opportunity','Fixture department','Description','Responsibilities','Skills','Eligibility','Duration','remote',now(),now()+interval '1 day')`,[slug]);
  await pool.query("INSERT INTO palonex_private.intern_application(id,candidate_id,opportunity,profile_snapshot) VALUES($1,$2,$3,'{}')",
    [resource,owner,slug]);
  return {owner,other,staff,staffEmail,resource,async cleanup() {
    await pool.query(`DELETE FROM palonex_private.private_document_audit WHERE document_id IN
      (SELECT id FROM palonex_private.private_document WHERE owner_id=$1)`,[owner]);
    await pool.query("DELETE FROM palonex_private.private_document WHERE owner_id=$1",[owner]);
    await pool.query("DELETE FROM palonex_private.identity_user WHERE id=ANY($1::text[])",[[owner,other]]);
    await pool.query("DELETE FROM palonex_private.intern_opportunity WHERE slug=$1",[slug]);
    await pool.query("DELETE FROM palonex_private.staff_access_audit WHERE target_id=$1",[staff]);
    await pool.query("DELETE FROM palonex_private.admin_user WHERE id=$1",[staff]);
  }};
}
