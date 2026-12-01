import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import pg from "pg";
import { adminEnquiry, changeEnquiry, overview } from "../../lib/server/admin-enquiries.ts";
import { inboxPage, listEnquiries } from "../../lib/server/enquiries.ts";
import { requireOperations } from "../../lib/server/operations-access.ts";
import { operationsReport, reportCSV } from "../../lib/server/operations-reports.ts";
import { reportPeriod } from "../../features/admin/schema.ts";

const url = process.env.TEST_DATABASE_URL;
if (!url || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("Use a dedicated local database.");
process.env.DATABASE_URL = url;

test("CRM scope, workflow, audit, follow-ups, reporting, and aggregate export", async () => {
  const db = new pg.Client({ connectionString: url });
  const manager = { id: randomUUID(), role: "manager" } as const;
  const agent = { id: randomUUID(), role: "agent" } as const;
  const noRole = randomUUID();
  const ids = [randomUUID(), randomUUID()];
  const [id, hidden] = ids;
  const email = `${id}@example.test`;
  await db.connect();
  try {
    await db.query(`INSERT INTO palonex_private.admin_user(id,name,email,"emailVerified","createdAt","updatedAt")
      SELECT id,'Operations fixture',id || '@example.test',true,now(),now() FROM unnest($1::text[]) id`, [[manager.id, agent.id, noRole]]);
    await db.query(`INSERT INTO palonex_private.admin_staff(user_id, operations_role)
      VALUES ($1,'manager'),($2,'agent'),($3,NULL)`, [manager.id, agent.id, noRole]);
    await db.query(`INSERT INTO palonex_private.enquiries
      (id,submission_id,fingerprint,full_name,email,category,subject,message,privacy_version,created_at)
      SELECT id,id,'fixture','Private Name',$2,'product','Operations fixture','Synthetic test message','fixture','2002-04-05T20:00:00Z'
      FROM unnest($1::uuid[]) id`, [ids, email]);
    assert.equal((await requireOperations(manager.id, true)).role, "manager");
    await assert.rejects(requireOperations(agent.id, true), { status: 403 });
    await assert.rejects(requireOperations(noRole), { status: 403 });
    assert.equal(await adminEnquiry(hidden, agent), null);
    await assert.rejects(changeEnquiry(agent, hidden, { action: "note", note: "Denied" }), { status: 404 });
    await assert.rejects(changeEnquiry(manager, id, { action: "assign", staff: noRole }), { status: 400 });
    await changeEnquiry(manager, id, { action: "assign", staff: agent.id });
    await assert.rejects(changeEnquiry(agent, id, { action: "assign", staff: manager.id }), { status: 403 });
    await changeEnquiry(agent, id, { action: "priority", priority: "HIGH" });
    const listing = inboxPage(await listEnquiries({ search: email, priority: "HIGH", start: "2002-04-05", end: "2002-04-05", assignment: agent.id }, agent.id));
    assert.deepEqual(listing.items.map(item => item.id), [id]);
    assert.ok(!JSON.stringify(listing).includes(email));
    assert.equal((await listEnquiries({ search: email, assignment: "unassigned" })).items[0].id, hidden);
    assert.equal((await listEnquiries({ search: email, start: "2002-04-06" })).items.length, 0);
    await changeEnquiry(agent, id, { action: "status", from: "NEW", to: "REVIEWING" });
    await changeEnquiry(agent, id, { action: "status", from: "REVIEWING", to: "QUALIFIED" });
    await assert.rejects(changeEnquiry(agent, id, { action: "status", from: "QUALIFIED", to: "CONVERTED" }), { status: 403 });
    await assert.rejects(changeEnquiry(manager, id, { action: "status", from: "QUALIFIED", to: "CLOSED" }), { status: 400 });
    await changeEnquiry(agent, id, { action: "note", note: "Internal test note" });
    await assert.rejects(changeEnquiry(agent, id, { action: "followup", due: "2002-04-05T21:00:00.000Z", staff: manager.id, description: "Denied" }), { status: 403 });
    await changeEnquiry(agent, id, { action: "followup", due: "2002-04-05T21:00:00.000Z", staff: agent.id, description: "Call fixture contact" });
    const detail = await adminEnquiry(id, agent);
    assert.equal(detail?.notes[0].body, "Internal test note");
    assert.equal(detail?.enquiry.message, "Synthetic test message");
    assert.equal((await overview(agent)).pending.overdue, 1);
    const followup = detail!.followups[0].id;
    await assert.rejects(changeEnquiry(manager, hidden, { action: "complete", id: followup }), { status: 404 });
    await changeEnquiry(agent, id, { action: "followup", id: followup, due: "2002-04-05T22:00:00.000Z", staff: agent.id, description: "Updated fixture call" });
    await changeEnquiry(agent, id, { action: "complete", id: followup });
    await assert.rejects(changeEnquiry(agent, id, { action: "complete", id: followup }), { status: 404 });
    await changeEnquiry(manager, id, { action: "status", from: "QUALIFIED", to: "CLOSED", reason: "Fixture closure" });
    assert.equal((await adminEnquiry(id, manager))?.enquiry.closure_reason, "Fixture closure");
    await assert.rejects(changeEnquiry(agent, id, { action: "status", from: "CLOSED", to: "REVIEWING" }), { status: 403 });
    await changeEnquiry(manager, id, { action: "status", from: "CLOSED", to: "REVIEWING" });
    await changeEnquiry(agent, id, { action: "status", from: "REVIEWING", to: "QUALIFIED" });
    await changeEnquiry(manager, id, { action: "status", from: "QUALIFIED", to: "CONVERTED" });
    await changeEnquiry(manager, id, { action: "status", from: "CONVERTED", to: "ARCHIVED" });
    assert.equal((await adminEnquiry(id, manager))?.audit.length, 13);
    await db.query("UPDATE palonex_private.enquiry_followup SET created_at='2002-04-05T23:00:00Z' WHERE id=$1", [followup]);
    const period = reportPeriod.parse({ start: "2002-04-05", end: "2002-04-05" });
    const report = await operationsReport(period);
    assert.deepEqual([report.received, report.converted, report.open, report.closed], [2, 1, 1, 1]);
    assert.deepEqual(report.followups, { scheduled: 1, completed: 1, overdue: 0 });
    assert.deepEqual(report.categories, [{ label: "product", total: 2 }]);
    assert.equal((await operationsReport({ start: "2002-04-06", end: "2002-04-06" })).received, 0);
    const csv = reportCSV(period, { ...report, categories: [{ label: ' =bad("x")', total: 2 }] });
    assert.match(csv, /"Conversion percent","50\.00"/);
    assert.ok(csv.includes(`"' =bad(""x"")"`));
    for (const privateField of [email, "Internal test note", "Synthetic test message"]) assert.ok(!csv.includes(privateField));
  } finally {
    await db.query("DELETE FROM palonex_private.enquiries WHERE id=ANY($1::uuid[])", [ids]);
    await db.query("DELETE FROM palonex_private.admin_user WHERE id=ANY($1::text[])", [[manager.id, agent.id, noRole]]);
    await db.end();
  }
});
