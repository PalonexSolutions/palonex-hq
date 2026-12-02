import "server-only";
import { notifyPublicAccount } from "./platform-notifications.ts";
import { capabilityAllowed, staffRole } from "./staff-capabilities.ts";
import type { PoolClient } from "pg";
import { active, transitions, type OpportunityInput, type Organization, type Proposal, type Role, type StaffChange, type Status } from "../../features/connect/schema.ts";
import { getDatabase, transaction } from "./database.ts";
import { HttpError } from "./http.ts";

export type Applicant = { id: string; name: string; email: string };
export type Staff = { id: string; role: Role };
export type Opportunity = Omit<OpportunityInput, "status" | "from"> & { updated_at: Date };
export type ManagedOpportunity = Opportunity & { status: OpportunityInput["status"] };
export type RequestSummary = { id: string; title: string; status: Status; submitted_at: Date | null; updated_at: Date };
type RequestDetail = Omit<RequestSummary,"title"> & { payload: Proposal; organization: Organization | null; opportunity: string | null };
type Meeting = { id: string; scheduled_at: Date; zone: string; kind: string; details: string; cancelled_at: Date | null };
const requestTable = "palonex_private.connect_request";
const publicView = "palonex_private.connect_public_opportunity";

export function connectRole(id: string) { return staffRole("connect",id); }
export async function connectStaff() {
  return (await getDatabase().query<{id:string;name:string}>(`SELECT s.user_id id,u.name
    FROM palonex_private.admin_staff s JOIN palonex_private.admin_user u ON u.id=s.user_id
    WHERE s.enabled AND s.connect_role IN ('reviewer','manager') ORDER BY u.name,s.user_id`)).rows;
}
async function audit(client: PoolClient, actor: Applicant|Staff, action: string, request: string|null,
  opportunity: string|null = null, from: string|null = null, to: string|null = null) {
  await client.query(`INSERT INTO palonex_private.connect_audit
    (request_id,opportunity,actor_id,actor_kind,action,previous_status,next_status) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
  [request,opportunity,actor.id,"role" in actor?"staff":"applicant",action,from,to]);
}
async function addUpdate(client: PoolClient, id: string, kind: string, body: string, notify = false) {
  const {rows:[event]} = await client.query<{id:string}>(
    "INSERT INTO palonex_private.connect_update(request_id,kind,body) VALUES ($1,$2,$3) RETURNING id",[id,kind,body]);
  if (notify) {
    const {rows:[row]} = await client.query<{owner_id:string}>(`SELECT owner_id FROM ${requestTable} WHERE id=$1`,[id]);
    await notifyPublicAccount(client,{owner:row.owner_id,module:"connect",resource:id,source:event.id,
      kind:kind==="meeting"||kind==="meeting_cancelled"?"meeting":kind==="information_requested"?"information":"activity"});
  }
}
export async function publicOpportunities(q = "", kind = "", page = 1) {
  return (await getDatabase().query<Opportunity>(`SELECT * FROM ${publicView}
    WHERE ($1='' OR strpos(lower(title||' '||description),lower($1))>0) AND ($2='' OR kind=$2)
    ORDER BY updated_at DESC,slug LIMIT 11 OFFSET $3`, [q,kind,(page-1)*10])).rows;
}
export async function getOpportunity(slug: string) {
  return (await getDatabase().query<Opportunity>(`SELECT * FROM ${publicView} WHERE slug=$1`,[slug])).rows[0];
}
export async function connectSitemap() {
  return (await getDatabase().query<Pick<Opportunity,"slug"|"updated_at">>(`SELECT slug,updated_at FROM ${publicView} ORDER BY slug`)).rows;
}
export async function staffOpportunities() {
  return (await getDatabase().query<ManagedOpportunity>(`SELECT * FROM palonex_private.connect_opportunity ORDER BY updated_at DESC,slug LIMIT 100`)).rows;
}
export async function staffOpportunity(slug: string) {
  return (await getDatabase().query<ManagedOpportunity>("SELECT * FROM palonex_private.connect_opportunity WHERE slug=$1",[slug])).rows[0];
}
export async function saveOpportunity(staff: Staff, input: OpportunityInput) {
  if (!capabilityAllowed("connect",staff.role,"manage")) throw new HttpError(403,"Connect manager access is required.");
  await transaction(async client=>{
    const {rows:[previous]} = await client.query<{status:string}>(
      "SELECT status FROM palonex_private.connect_opportunity WHERE slug=$1 FOR UPDATE",[input.slug]);
    const from = previous?.status ?? null;
    if (from!==input.from || from==="closed" || (!from && input.status!=="draft") ||
      (from==="published" && input.status==="draft")) throw new HttpError(409,"The opportunity status changed or this transition is unavailable.");
    const saved = await client.query(`INSERT INTO palonex_private.connect_opportunity(slug,title,kind,description,eligibility,status)
      VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT (slug) DO UPDATE SET title=excluded.title,kind=excluded.kind,
      description=excluded.description,eligibility=excluded.eligibility,status=excluded.status,updated_at=now()
      WHERE connect_opportunity.status=$7`,[input.slug,input.title,input.kind,input.description,input.eligibility,input.status,from]);
    if (!saved.rowCount) throw new HttpError(409,"The opportunity already exists.");
    await audit(client,staff,"opportunity_saved",null,input.slug,from,input.status);
  });
}
export async function getOrganization(id: string) {
  return (await getDatabase().query<Organization>(`SELECT name,kind,website,location,description FROM palonex_private.connect_organization
    WHERE owner_id=$1`,[id])).rows[0];
}
export async function saveOrganization(actor: Applicant, input: Organization) {
  await getDatabase().query(`INSERT INTO palonex_private.connect_organization(owner_id,name,kind,website,location,description)
    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(owner_id) DO UPDATE SET name=excluded.name,kind=excluded.kind,
    website=excluded.website,location=excluded.location,description=excluded.description`,
  [actor.id,input.name,input.kind,input.website,input.location,input.description]);
}
export async function saveDraft(actor: Applicant,id: string,input: Proposal) {
  if (input.opportunity && !await getOpportunity(input.opportunity)) {
    throw new HttpError(409,"Choose a published opportunity or save a general proposal.");
  }
  const result = await getDatabase().query(`INSERT INTO ${requestTable}(id,owner_id,payload,opportunity)
    VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,opportunity=excluded.opportunity,updated_at=now()
    WHERE connect_request.owner_id=$2 AND connect_request.status='draft'`,[id,actor.id,input,input.opportunity]);
  if (!result.rowCount) throw new HttpError(409,"This draft is unavailable.");
}
async function lockRequest(client: PoolClient,id: string,owner: string|null = null) {
  const {rows:[item]} = await client.query<RequestDetail>(`SELECT id,payload,status,opportunity,submitted_at,organization,updated_at
    FROM ${requestTable} WHERE id=$1 AND ($2::text IS NULL OR owner_id=$2) FOR UPDATE`,[id,owner]);
  if (!item || (!owner && item.status==="draft")) throw new HttpError(404,"Request not found.");
  return item;
}
export async function submit(actor: Applicant,id: string) {
  await transaction(async client=>{
    const item = await lockRequest(client,id,actor.id);
    if (item.submitted_at) return;
    if (item.opportunity) {
      const result = await client.query("SELECT slug FROM palonex_private.connect_opportunity WHERE slug=$1 AND status='published' FOR SHARE",[item.opportunity]);
      if (!result.rowCount) throw new HttpError(409,"That opportunity is closed. Choose a general proposal instead.");
    }
    let organization: Organization|null = null;
    if (item.payload.useOrganization) {
      organization = (await client.query<Organization>(`SELECT name,kind,website,location,description
        FROM palonex_private.connect_organization WHERE owner_id=$1`,[actor.id])).rows[0] ?? null;
      if (!organization) throw new HttpError(400,"Save an organization profile or submit as an individual.");
    }
    await client.query(`UPDATE ${requestTable} SET organization=$2,contact=$3,status='submitted',submitted_at=now(),updated_at=now() WHERE id=$1`,
      [id,organization,{name:actor.name,email:actor.email}]);
    await audit(client,actor,"submitted",id,null,"draft","submitted");
    await addUpdate(client,id,"status","Request submitted.");
  });
}
async function cancelMeeting(client: PoolClient,id: string,meeting: string|null = null) {
  const result = await client.query(`UPDATE palonex_private.connect_meeting SET cancelled_at=now()
    WHERE request_id=$1 AND cancelled_at IS NULL AND ($2::uuid IS NULL OR id=$2)`,[id,meeting]);
  return Boolean(result.rowCount);
}
export async function applicantAction(actor: Applicant,id: string,action: "respond"|"withdraw",body: string) {
  await transaction(async client=>{
    const item = await lockRequest(client,id,actor.id);
    if (!active(item.status)) throw new HttpError(409,"This request is no longer open for changes.");
    if (action==="withdraw") {
      await client.query(`UPDATE ${requestTable} SET status='withdrawn',updated_at=now() WHERE id=$1`,[id]);
      if (await cancelMeeting(client,id)) {
        await addUpdate(client,id,"meeting_cancelled","Meeting cancelled.");
        await audit(client,actor,"meeting_cancelled",id);
      }
      await addUpdate(client,id,"status","Request withdrawn.");
      await audit(client,actor,"withdrawn",id,null,item.status,"withdrawn");
    } else {
      const {rows:[last]} = await client.query<{kind:string}>(`SELECT kind FROM palonex_private.connect_update
        WHERE request_id=$1 AND kind IN ('response','information_requested') ORDER BY id DESC LIMIT 1`,[id]);
      if (last?.kind!=="information_requested") throw new HttpError(409,"There is no open information request.");
      await addUpdate(client,id,"response",body);
      await client.query(`UPDATE ${requestTable} SET updated_at=now() WHERE id=$1`,[id]);
      await audit(client,actor,"response_received",id);
    }
  });
}
export async function applicantRequests(owner: string, page: number) {
  return (await getDatabase().query<RequestSummary>(`SELECT id,payload->>'title' title,status,submitted_at,updated_at
    FROM ${requestTable} WHERE owner_id=$1 ORDER BY updated_at DESC,id LIMIT 21 OFFSET $2`,[owner,(page-1)*20])).rows;
}
export async function staffRequests(q: string,status: string,page: number) {
  return (await getDatabase().query<RequestSummary>(`SELECT id,payload->>'title' title,status,submitted_at,updated_at
    FROM ${requestTable} WHERE submitted_at IS NOT NULL
    AND ($1='' OR strpos(lower(concat_ws(' ',id::text,payload->>'title',organization->>'name')),lower($1))>0)
    AND ($2='' OR status=$2) ORDER BY submitted_at DESC,id LIMIT 21 OFFSET $3`,[q,status,(page-1)*20])).rows;
}
async function requestUpdates(id: string, client?: PoolClient) {
  return (await (client ?? getDatabase()).query<{id:string;kind:string;body:string;created_at:Date}>(`SELECT id,kind,body,created_at
    FROM palonex_private.connect_update WHERE request_id=$1 ORDER BY id DESC LIMIT 80`,[id])).rows;
}
export async function applicantRequest(actor: Applicant,id: string) {
  return transaction(async client=>{
    const {rows:[item]} = await client.query<RequestDetail>(`SELECT id,payload,status,organization,opportunity,submitted_at,updated_at
      FROM ${requestTable} WHERE id=$1 AND owner_id=$2`,[id,actor.id]);
    if (!item) return null;
    const updates = await requestUpdates(id,client);
    const meetings = await client.query<Meeting>(`
      SELECT id,scheduled_at,zone,kind,details,cancelled_at FROM palonex_private.connect_meeting
      WHERE request_id=$1 AND cancelled_at IS NULL ORDER BY scheduled_at`,[id]);
    const lastInformation = await client.query<{kind:string}>(`SELECT kind FROM palonex_private.connect_update
      WHERE request_id=$1 AND kind IN ('information_requested','response') ORDER BY id DESC LIMIT 1`,[id]);
    return {item,updates,meetings:meetings.rows,informationPending:lastInformation.rows[0]?.kind==="information_requested"};
  },getDatabase(),5000,true);
}
export async function staffRequest(id: string) {
  const db = getDatabase();
  const {rows:[item]} = await db.query<RequestDetail & {contact:Pick<Applicant,"name"|"email">;reviewer_id:string|null}>(`
    SELECT id,payload,status,organization,opportunity,submitted_at,updated_at,contact,reviewer_id
    FROM ${requestTable} WHERE id=$1 AND submitted_at IS NOT NULL`,[id]);
  if (!item) return null;
  const [updates,meetings,notes,audit] = await Promise.all([
    requestUpdates(id),db.query<Meeting>("SELECT * FROM palonex_private.connect_meeting WHERE request_id=$1 ORDER BY scheduled_at DESC LIMIT 30",[id]),
    db.query<{id:string;body:string;created_at:Date}>("SELECT id,body,created_at FROM palonex_private.connect_note WHERE request_id=$1 ORDER BY id DESC LIMIT 50",[id]),
    db.query<{id:string;action:string;next_status:string|null;actor_kind:string;actor_name:string|null;created_at:Date}>(`
      SELECT a.id,a.action,a.next_status,a.actor_kind,a.created_at,u.name actor_name FROM palonex_private.connect_audit a
      LEFT JOIN palonex_private.admin_user u ON a.actor_kind='staff' AND u.id=a.actor_id WHERE a.request_id=$1 ORDER BY a.id DESC LIMIT 80`,[id]),
  ]);
  return {item,updates,meetings:meetings.rows,notes:notes.rows,audit:audit.rows};
}

export async function review(staff: Staff,id: string,change: StaffChange) {
  if (!capabilityAllowed("connect",staff.role,"edit")) throw new HttpError(403,"Connect reviewer access is required.");
  if (staff.role!=="manager" && (change.action==="assign" || change.action==="meeting" || change.action==="meeting_cancelled" ||
    (change.action==="status" && ["accepted","declined","closed"].includes(change.to)))) {
    throw new HttpError(403,"Connect manager access is required.");
  }
  await transaction(async client=>{
    const item = await lockRequest(client,id);
    if (change.action==="status") {
      if (change.from!==item.status || !transitions[item.status].includes(change.to)) throw new HttpError(409,"Invalid or outdated status transition.");
      await client.query(`UPDATE ${requestTable} SET status=$2,updated_at=now(),
        first_review_at=coalesce(first_review_at,now()),decision=CASE WHEN $2 IN ('accepted','declined') THEN $2 ELSE decision END WHERE id=$1`,[id,change.to]);
      if (!active(change.to) && await cancelMeeting(client,id)) {
        await addUpdate(client,id,"meeting_cancelled","Meeting cancelled.",true);
        await audit(client,staff,"meeting_cancelled",id);
      }
      await addUpdate(client,id,"status",`Status changed to ${change.to.replaceAll("_"," ")}.`,true);
      await audit(client,staff,"status_changed",id,null,item.status,change.to);
      return;
    }
    let event: string = change.action;
    if (change.action==="note") {
      await client.query("INSERT INTO palonex_private.connect_note(request_id,actor_id,body) VALUES ($1,$2,$3)",[id,staff.id,change.body]);
    } else if (change.action==="assign") {
      if (change.staff && !(await client.query(`SELECT 1 FROM palonex_private.admin_staff
        WHERE user_id=$1 AND enabled AND connect_role IN ('reviewer','manager')`,[change.staff])).rowCount) {
        throw new HttpError(400,"Choose an enabled Connect reviewer or manager.");
      }
      await client.query(`UPDATE ${requestTable} SET reviewer_id=$2 WHERE id=$1`,[id,change.staff]);
    } else if (change.action==="message" || change.action==="information_requested") {
      if (change.action==="information_requested" && !active(item.status)) throw new HttpError(409,"This request is no longer open.");
      await addUpdate(client,id,change.action,change.body,true);
    } else if (change.action==="meeting") {
      if (!active(item.status) || Date.parse(change.at)<=Date.now()) throw new HttpError(409,"Choose a future time for an active request.");
      const rescheduled = await cancelMeeting(client,id);
      await client.query(`INSERT INTO palonex_private.connect_meeting(request_id,scheduled_at,zone,kind,details)
        VALUES ($1,$2,$3,$4,$5)`,[id,change.at,change.zone,change.kind,change.details]);
      await addUpdate(client,id,"meeting",rescheduled?"Meeting rescheduled.":"Meeting scheduled.",true);
      event = rescheduled?"meeting_rescheduled":"meeting_scheduled";
    } else if (change.action==="meeting_cancelled") {
      if (!await cancelMeeting(client,id,change.id)) throw new HttpError(409,"This meeting is no longer active.");
      await addUpdate(client,id,"meeting_cancelled","Meeting cancelled.",true);
    }
    if (change.action!=="note" && change.action!=="assign") {
      await client.query(`UPDATE ${requestTable} SET updated_at=now() WHERE id=$1`,[id]);
    }
    await audit(client,staff,change.action==="assign"?"reviewer_assigned":event,id);
  });
}
export async function reports(start: string,end: string) {
  return (await getDatabase().query<{section:string;label:string;value:string}>(`
    WITH cohort AS (
      SELECT * FROM ${requestTable} WHERE submitted_at >= ($1::date::timestamp AT TIME ZONE 'UTC')
        AND submitted_at < (($2::date+1)::timestamp AT TIME ZONE 'UTC')
    )
    SELECT 'Summary' section,'Requests received' label,count(*)::text value FROM cohort
    UNION ALL SELECT 'Summary','Accepted',count(*) FILTER(WHERE decision='accepted')::text FROM cohort
    UNION ALL SELECT 'Summary','Declined',count(*) FILTER(WHERE decision='declined')::text FROM cohort
    UNION ALL SELECT 'Summary','Open pipeline',count(*) FILTER(WHERE status IN ('submitted','under_review','discussion'))::text FROM cohort
    UNION ALL SELECT 'Summary','Mean hours to first review',coalesce(round(avg(extract(epoch FROM first_review_at-submitted_at)/3600),2)::text,'Unavailable') FROM cohort
    UNION ALL SELECT 'Type',payload->>'kind',count(*)::text FROM cohort GROUP BY 2
    UNION ALL SELECT 'Status',status,count(*)::text FROM cohort GROUP BY status
    UNION ALL SELECT 'Received (UTC)',to_char(submitted_at AT TIME ZONE 'UTC','YYYY-MM-DD'),count(*)::text FROM cohort GROUP BY 2
    ORDER BY 1,2`,[start,end])).rows;
}
