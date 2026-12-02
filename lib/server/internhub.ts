import "server-only";
import { notifyPublicAccount } from "./platform-notifications.ts";
import { capabilityAllowed, staffRole } from "./staff-capabilities.ts";
import type { PoolClient } from "pg";
import { applicationTransitions, opportunityTransitions, withdrawable, type ApplicationStatus,
  type OpportunityInput, type ProfileInput, type RecruitmentRole, type ReviewInput } from "../../features/internhub/schema.ts";
import { getDatabase, transaction } from "./database.ts";
import { HttpError } from "./http.ts";

export type Staff = { id: string; role: RecruitmentRole };
export type Candidate = { id: string; name: string; email: string };
export type Opportunity = Omit<OpportunityInput,"opens_at"|"closes_at"> & { opens_at: Date; closes_at: Date; updated_at: Date };
export type Application = { id: string; opportunity: string; title: string; status: ApplicationStatus; created_at: Date };
type Snapshot = ProfileInput & Pick<Candidate,"name"|"email">;
export type Interview = { id: string; scheduled_at: Date; time_zone: string; kind: string; details: string;
  state: "draft"|"invited"|"completed"|"cancelled"; interviewer_id: string | null; evaluation: string };
const db = getDatabase;
const opportunityTable = "palonex_private.intern_opportunity";
const visible = "palonex_private.intern_open_opportunity";

export function recruitmentRole(id: string) { return staffRole("internhub",id); }

function manager(actor: Staff) {
  if (!capabilityAllowed("internhub",actor.role,"manage")) throw new HttpError(403, "Recruitment manager access is required.");
}

export async function recruitmentStaff() {
  return (await db().query<{ id: string; name: string }>(`
    SELECT s.user_id AS id,u.name FROM palonex_private.admin_staff s JOIN palonex_private.admin_user u ON u.id=s.user_id
    WHERE s.enabled AND s.recruitment_role IS NOT NULL ORDER BY u.name,s.user_id`)).rows;
}

export async function openOpportunities(q = "", department = "", arrangement = "", page = 1) {
  return (await db().query<Opportunity>(`SELECT * FROM ${visible}
    WHERE ($1='' OR strpos(lower(concat_ws(' ',title,department,description,skills)),lower($1))>0)
      AND ($2='' OR department=$2) AND ($3='' OR arrangement=$3)
    ORDER BY closes_at,slug LIMIT 11 OFFSET $4`, [q, department, arrangement, (page-1)*10])).rows;
}

export async function openDepartments() {
  return (await db().query<{ department: string }>(`SELECT DISTINCT department FROM ${visible} ORDER BY department`)).rows;
}

export async function opportunity(slug: string, staff = false) {
  return (await db().query<Opportunity>(`SELECT * FROM ${staff ? opportunityTable : visible} WHERE slug=$1`, [slug])).rows[0];
}

export async function opportunitySitemap() {
  return (await db().query<{ slug: string; updated_at: Date }>(`
    SELECT slug,updated_at FROM ${visible} ORDER BY slug`)).rows;
}

export async function staffOpportunities(page: number) {
  return (await db().query<Opportunity>(`SELECT * FROM ${opportunityTable}
    ORDER BY updated_at DESC,slug LIMIT 21 OFFSET $1`, [(page-1)*20])).rows;
}

async function audit(client: PoolClient, actor: Candidate | Staff, key: { opportunity: string } | { application: string },
  action: string, from: string | null = null, to: string | null = null, candidateVisible = false, detail: string | null = null) {
  const {rows:[event]} = await client.query<{id:string}>(`INSERT INTO palonex_private.intern_audit
    (opportunity,application_id,actor_id,actor_kind,action,previous_status,new_status,candidate_visible,detail)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
  ["opportunity" in key ? key.opportunity : null, "application" in key ? key.application : null, actor.id,
    "role" in actor ? "staff" : "candidate", action, from, to, candidateVisible, detail]);
  if (candidateVisible && "role" in actor && "application" in key) {
    const {rows:[row]} = await client.query<{candidate_id:string}>(
      "SELECT candidate_id FROM palonex_private.intern_application WHERE id=$1",[key.application]);
    await notifyPublicAccount(client,{
      owner:row.candidate_id,module:"internhub",resource:key.application,source:event.id,
      kind:action.startsWith("interview_")?"interview":"activity",
    });
  }
}

export async function saveOpportunity(actor: Staff, input: OpportunityInput) {
  manager(actor);
  return transaction(async client => {
    const previous = (await client.query<Opportunity>(`SELECT * FROM ${opportunityTable} WHERE slug=$1 FOR UPDATE`, [input.slug])).rows[0];
    if ((previous?.version ?? 0) !== input.version) throw new HttpError(409, "The opportunity changed. Reload before saving.");
    if (!previous && input.status !== "draft") throw new HttpError(409, "Save a draft before publishing.");
    if (previous && (previous.status === "archived" || (previous.status !== input.status &&
      !opportunityTransitions[previous.status].includes(input.status)))) throw new HttpError(409, "Invalid opportunity transition.");
    if (input.status === "published" && Date.parse(input.closes_at) <= Date.now()) throw new HttpError(400, "Choose a future closing time.");
    const saved = await client.query(`
      INSERT INTO ${opportunityTable} (slug,title,department,description,responsibilities,skills,eligibility,education,duration,
        location,openings,arrangement,opens_at,closes_at,status)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
      ON CONFLICT (slug) DO UPDATE SET title=excluded.title,department=excluded.department,description=excluded.description,
        responsibilities=excluded.responsibilities,skills=excluded.skills,eligibility=excluded.eligibility,education=excluded.education,
        duration=excluded.duration,location=excluded.location,openings=excluded.openings,arrangement=excluded.arrangement,
        opens_at=excluded.opens_at,closes_at=excluded.closes_at,status=excluded.status,updated_at=now(),version=${opportunityTable}.version+1
      WHERE ${opportunityTable}.version=$16`, [input.slug,input.title,input.department,input.description,input.responsibilities,
      input.skills,input.eligibility,input.education,input.duration,input.location,input.openings,input.arrangement,
      input.opens_at,input.closes_at,input.status,input.version]);
    if (!saved.rowCount) throw new HttpError(409, "The opportunity changed. Reload before saving.");
    await audit(client, actor, { opportunity: input.slug }, previous ? "opportunity_updated" : "opportunity_created", previous?.status, input.status);
  });
}

export async function candidateProfile(id: string) {
  return (await db().query<ProfileInput>(`
    SELECT education,institution,skills,experience,location FROM palonex_private.intern_profile WHERE candidate_id=$1`, [id])).rows[0];
}

export async function saveCandidateProfile(candidate: Candidate, profile: ProfileInput) {
  await db().query(`INSERT INTO palonex_private.intern_profile (candidate_id,education,institution,skills,experience,location)
    VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (candidate_id) DO UPDATE SET
    education=excluded.education,institution=excluded.institution,skills=excluded.skills,experience=excluded.experience,
    location=excluded.location,updated_at=now()`, [candidate.id,profile.education,profile.institution,profile.skills,profile.experience,profile.location]);
}

export async function submitApplication(candidate: Candidate, slug: string, statement: string) {
  try {
    return await transaction(async client => {
      const lock = await client.query(`SELECT slug FROM ${opportunityTable} WHERE slug=$1 FOR SHARE`, [slug]);
      if (!lock.rowCount || !(await client.query(`SELECT 1 FROM ${opportunityTable}
        WHERE slug=$1 AND status='published' AND opens_at<=clock_timestamp() AND closes_at>clock_timestamp()`, [slug])).rowCount) {
        throw new HttpError(409, "This opportunity is not accepting applications.");
      }
      const { rows: [profile] } = await client.query<ProfileInput>(`
        SELECT education,institution,skills,experience,location FROM palonex_private.intern_profile WHERE candidate_id=$1`, [candidate.id]);
      if (!profile) throw new HttpError(400, "Complete your candidate profile before applying.");
      const { rows: [result] } = await client.query<{ id: string }>(`
        INSERT INTO palonex_private.intern_application (candidate_id,opportunity,profile_snapshot,statement)
        VALUES ($1,$2,$3,$4) RETURNING id`, [candidate.id,slug,{ ...profile,name:candidate.name,email:candidate.email },statement]);
      await audit(client,candidate,{ application:result.id },"submitted",null,"submitted",true);
      return result.id;
    });
  } catch (error) {
    if ((error as { code?: string } | null)?.code === "23505") throw new HttpError(409, "You already have an active application for this opportunity.");
    throw error;
  }
}

async function cancelOpenInterviews(client: PoolClient, actor: Candidate | Staff, id: string) {
  const previous = (await client.query<{state:string}>(`SELECT state FROM palonex_private.intern_interview
    WHERE application_id=$1 AND state IN ('draft','invited')`,[id])).rows[0];
  if (!previous) return;
  await client.query(`UPDATE palonex_private.intern_interview SET state='cancelled'
    WHERE application_id=$1 AND state IN ('draft','invited')`, [id]);
  await audit(client,actor,{application:id},"interview_cancelled",null,null,previous.state==="invited");
}

export async function withdrawApplication(candidate: Candidate, id: string) {
  await transaction(async client => {
    const { rows: [row] } = await client.query<{status:ApplicationStatus}>(`
      SELECT status FROM palonex_private.intern_application WHERE id=$1 AND candidate_id=$2 FOR UPDATE`,[id,candidate.id]);
    if (!row) throw new HttpError(404,"Application not found.");
    if (!withdrawable(row.status)) throw new HttpError(409,"This application can no longer be withdrawn.");
    await client.query("UPDATE palonex_private.intern_application SET status='withdrawn',updated_at=now() WHERE id=$1",[id]);
    await cancelOpenInterviews(client,candidate,id);
    await audit(client,candidate,{application:id},"withdrawn",row.status,"withdrawn",true);
  });
}

export async function candidateApplications(id: string, page: number) {
  return (await db().query<Application>(`SELECT a.id,a.status,a.opportunity,a.created_at,o.title
    FROM palonex_private.intern_application a JOIN ${opportunityTable} o ON o.slug=a.opportunity
    WHERE a.candidate_id=$1 ORDER BY a.created_at DESC,a.id DESC LIMIT 21 OFFSET $2`,[id,(page-1)*20])).rows;
}

export async function staffApplications(q: string, status: string, page: number) {
  return (await db().query<Application>(`SELECT a.id,a.status,a.opportunity,a.created_at,o.title
    FROM palonex_private.intern_application a JOIN ${opportunityTable} o ON o.slug=a.opportunity
    WHERE ($1='' OR strpos(lower(concat_ws(' ',o.title,a.profile_snapshot->>'name',a.id::text)),lower($1))>0)
      AND ($2='' OR a.status=$2)
    ORDER BY a.created_at DESC,a.id DESC LIMIT 21 OFFSET $3`,[q,status,(page-1)*20])).rows;
}

type CandidateEvent = { id: string; action: string; new_status: ApplicationStatus | null; created_at: Date };
export async function candidateApplication(candidate: Candidate, id: string) {
  const { rows: [app] } = await db().query<Application>(`SELECT a.id,a.status,a.opportunity,a.created_at,o.title
    FROM palonex_private.intern_application a JOIN ${opportunityTable} o ON o.slug=a.opportunity
    WHERE a.id=$1 AND a.candidate_id=$2`,[id,candidate.id]);
  if (!app) return null;
  const [events, interviews] = await Promise.all([
    db().query<CandidateEvent>(`SELECT id,action,new_status,created_at FROM palonex_private.intern_audit
      WHERE application_id=$1 AND candidate_visible ORDER BY id DESC LIMIT 50`,[id]),
    db().query<Pick<Interview,"id"|"scheduled_at"|"time_zone"|"kind"|"details"|"state">>(`
      SELECT id,scheduled_at,time_zone,kind,details,state FROM palonex_private.intern_interview
      WHERE application_id=$1 AND state IN ('invited','completed') ORDER BY scheduled_at DESC LIMIT 20`,[id]),
  ]);
  return { app, events:events.rows, interviews:interviews.rows };
}

export async function staffApplication(id: string) {
  const { rows: [app] } = await db().query<Application & { profile_snapshot:Snapshot; statement:string; reviewer_id:string|null }>(`
    SELECT a.id,a.status,a.opportunity,a.created_at,o.title,a.profile_snapshot,a.statement,a.reviewer_id
    FROM palonex_private.intern_application a JOIN ${opportunityTable} o ON o.slug=a.opportunity WHERE a.id=$1`,[id]);
  if (!app) return null;
  const [events, interviews] = await Promise.all([
    db().query<CandidateEvent & { detail:string|null; actor_name:string|null }>(`
      SELECT a.id,a.action,a.new_status,a.created_at,a.detail,u.name AS actor_name FROM palonex_private.intern_audit a
      LEFT JOIN palonex_private.admin_user u ON a.actor_kind='staff' AND u.id=a.actor_id
      WHERE a.application_id=$1 ORDER BY a.id DESC LIMIT 50`,[id]),
    db().query<Interview>("SELECT * FROM palonex_private.intern_interview WHERE application_id=$1 ORDER BY created_at DESC LIMIT 30",[id]),
  ]);
  return { app, events:events.rows, interviews:interviews.rows };
}

async function checkAssignee(client: PoolClient, id: string) {
  if (!(await client.query("SELECT 1 FROM palonex_private.admin_staff WHERE user_id=$1 AND enabled AND recruitment_role IS NOT NULL",[id])).rowCount) {
    throw new HttpError(400,"Choose an enabled recruitment staff member.");
  }
}

export async function reviewApplication(actor: Staff,id: string,input: ReviewInput) {
  await transaction(async client => {
    const { rows:[app] } = await client.query<{status:ApplicationStatus; reviewer_id:string|null}>(`
      SELECT status,reviewer_id FROM palonex_private.intern_application WHERE id=$1 FOR UPDATE`,[id]);
    if (!app) throw new HttpError(404,"Application not found.");
    const key = {application:id};
    switch(input.action) {
      case "note":
        await audit(client,actor,key,"evaluation_note",null,null,false,input.note);
        break;
      case "assign":
        manager(actor);
        if (input.staff) await checkAssignee(client,input.staff);
        if (input.staff === app.reviewer_id) return;
        await client.query("UPDATE palonex_private.intern_application SET reviewer_id=$2,updated_at=now() WHERE id=$1",[id,input.staff]);
        await audit(client,actor,key,"reviewer_assigned");
        break;
      case "status":
        if (["selected","rejected"].includes(input.to)) manager(actor);
        if (app.status !== input.from || !applicationTransitions[app.status].includes(input.to)) {
          throw new HttpError(409,"Invalid or outdated application transition.");
        }
        await client.query("UPDATE palonex_private.intern_application SET status=$2,updated_at=now() WHERE id=$1",[id,input.to]);
        if (["selected","rejected"].includes(input.to)) await cancelOpenInterviews(client,actor,id);
        await audit(client,actor,key,"status_changed",app.status,input.to,true);
        break;
      case "interview": {
        manager(actor);
        if (!["shortlisted","interview"].includes(app.status)) throw new HttpError(409,"Shortlist the candidate before scheduling.");
        if (Date.parse(input.scheduled_at)<=Date.now()) throw new HttpError(400,"Choose a future interview time.");
        await checkAssignee(client,input.interviewer);
        const previous = (await client.query<{state:string}>(`SELECT state FROM palonex_private.intern_interview
          WHERE application_id=$1 AND state IN ('draft','invited')`,[id])).rows[0];
        if (previous) await client.query(`UPDATE palonex_private.intern_interview SET state='cancelled'
          WHERE application_id=$1 AND state IN ('draft','invited')`,[id]);
        await client.query(`INSERT INTO palonex_private.intern_interview
          (application_id,scheduled_at,time_zone,kind,details,interviewer_id,state) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [id,input.scheduled_at,input.time_zone,input.kind,input.details,input.interviewer,input.invite?"invited":"draft"]);
        if (input.invite) await client.query("UPDATE palonex_private.intern_application SET status='interview',updated_at=now() WHERE id=$1",[id]);
        await audit(client,actor,key, input.invite ? (previous?.state === "invited" ? "interview_rescheduled" : "interview_invited")
          : previous?.state === "invited" ? "interview_cancelled" : "interview_drafted",
        app.status,input.invite?"interview":app.status,input.invite || previous?.state === "invited");
        break;
      }
      case "cancel":
      case "complete": {
        manager(actor);
        const current = (await client.query<{state:string}>(`SELECT state FROM palonex_private.intern_interview
          WHERE id=$1 AND application_id=$2`,[input.id,id])).rows[0];
        if (!current || !["draft","invited"].includes(current.state) || (input.action==="complete" && current.state!=="invited")) {
          throw new HttpError(409,"Interview is not active.");
        }
        await client.query("UPDATE palonex_private.intern_interview SET state=$2,evaluation=$3 WHERE id=$1",
          [input.id,input.action==="complete"?"completed":"cancelled",input.action==="complete"?input.evaluation:""]);
        await audit(client,actor,key,input.action==="complete"?"interview_completed":"interview_cancelled",null,null,current.state==="invited");
        break;
      }
    }
  });
}

export async function recruitmentReport(start: string,end: string) {
  const { rows } = await db().query<{group_name:string; label:string; total:number}>(`
    WITH scoped AS (SELECT * FROM palonex_private.intern_application
      WHERE created_at >= ($1::date::timestamp AT TIME ZONE 'UTC') AND created_at < (($2::date+1)::timestamp AT TIME ZONE 'UTC'))
    SELECT 'Status' AS group_name,status AS label,count(*)::int AS total FROM scoped GROUP BY status
    UNION ALL SELECT 'Opportunity',opportunity,count(*)::int FROM scoped GROUP BY opportunity
    UNION ALL SELECT 'Received (UTC)',to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD'),count(*)::int FROM scoped GROUP BY 2
    UNION ALL SELECT 'Interview',i.state,count(*)::int FROM palonex_private.intern_interview i JOIN scoped a ON a.id=i.application_id GROUP BY i.state
    UNION ALL SELECT 'Catalog',status,count(*)::int FROM ${opportunityTable} GROUP BY status
    ORDER BY 1,2`,[start,end]);
  return rows;
}

export async function opportunityHistory(slug: string) {
  return (await db().query<{id:string; action:string; new_status:string|null; created_at:Date}>(`
    SELECT id,action,new_status,created_at FROM palonex_private.intern_audit
    WHERE opportunity=$1 ORDER BY id DESC LIMIT 20`,[slug])).rows;
}
export async function recruitmentInterviews() {
  return (await db().query<Pick<Interview,"id"|"state"|"scheduled_at"> & {application_id:string;title:string}>(`
    SELECT i.id,i.state,i.scheduled_at,i.application_id,o.title
    FROM palonex_private.intern_interview i JOIN palonex_private.intern_application a ON a.id=i.application_id
    JOIN ${opportunityTable} o ON o.slug=a.opportunity
    WHERE i.state IN ('draft','invited') ORDER BY i.scheduled_at,i.id LIMIT 50`)).rows;
}
