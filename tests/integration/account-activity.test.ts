import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mock, test } from "node:test";
import pg from "pg";
import { accountActivity, accountActivityDetail, accountNotificationStatus, projectActivitySummary } from "../../lib/server/account-activity.ts";
import { getDatabase } from "../../lib/server/database.ts";
import { activityFilters } from "../../features/admin/account-activity.ts";

const fixture = new URL(process.env.TEST_DATABASE_URL ?? "postgresql://127.0.0.1/invalid");
if (!process.env.TEST_DATABASE_URL || !["127.0.0.1", "localhost"].includes(fixture.hostname)) {
  throw new Error("Use a disposable local TEST_DATABASE_URL.");
}
const restriction = new URL(fixture);
restriction.username = "palonex_runtime";
restriction.password = "";
process.env.DATABASE_URL = restriction.href;
process.env.APP_ORIGIN = "https://activity.example.test";
process.env.PUBLIC_AUTH_SECRET = randomUUID().repeat(2);

test("activity merges authoritative sources and preserves keyset boundaries and redaction", async () => {
  const owner = new pg.Pool({ connectionString: fixture.href });
  const account = randomUUID(), other = randomUUID(), staff = randomUUID(), differentStaff = randomUUID();
  const sensitive = `synthetic-sensitive-${randomUUID()}`;
  const eventAt = "2024-04-12T10:00:00.654321Z";
  const cursorOptions = {};
  const third = randomUUID();
  const request = randomUUID();
  try {
    for (const id of [account, other, third]) {
      await owner.query(`INSERT INTO palonex_private.identity_user
        (id,name,email,"emailVerified","createdAt","updatedAt","consentVersion","consentedAt")
        VALUES ($1,'Activity fixture',$2,true,$3,$3,'test',$3)`,
      [id, `${id}@example.test`, id === third ? "2099-01-01T00:00:00Z" : eventAt]);
    }
    await owner.query("UPDATE palonex_private.identity_user SET lifecycle_version=1 WHERE id=$1", [account]);
    await owner.query(`INSERT INTO palonex_private.identity_audit (user_id,actor_id,previous_status,new_status,created_at)
      VALUES ($1,$2,'active','suspended',$3),($1,$2,'suspended','active',$3)`, [account, sensitive, eventAt]);
    const { rows: [audit] } = await owner.query<{ id: string }>(`
      INSERT INTO palonex_private.account_security_audit
        (target_id,actor_id,actor_type,action,outcome,reason_code,request_id,created_at)
      VALUES ($1,$2,'staff','reactivate','succeeded','policy_requirement',$3,$4) RETURNING id`, [account, staff, request, eventAt]);
    await owner.query(`INSERT INTO palonex_private.account_security_audit
      (target_id,actor_id,actor_type,action,outcome,request_id,created_at)
      SELECT $1,$2,'staff','revoke_sessions','denied',gen_random_uuid(),$3 FROM generate_series(1,13)`,
    [account, sensitive, eventAt]);
    await owner.query(`INSERT INTO palonex_private.account_security_audit
      (target_id,actor_id,actor_type,action,outcome,request_id,created_at)
      VALUES ($1,'fixture','system','email_delivery_cancelled','denied',gen_random_uuid(),$2)`, [account, eventAt]);
    await owner.query(`INSERT INTO palonex_private.account_security_audit
      (target_id,actor_id,actor_type,action,outcome,request_id,created_at)
      VALUES ($1,$2,'staff','resend_verification','denied',gen_random_uuid(),$3)`, [account, sensitive, eventAt]);
    await owner.query(`INSERT INTO palonex_private.identity_mail
      (id,user_id,kind,digest,payload,expires_at,email_version,request_id,sent_at)
      VALUES (gen_random_uuid(),$1,'verify',$2,$3,now()+interval '1 hour',0,gen_random_uuid(),$4)`,
    [account, createHash("sha256").update(sensitive).digest("hex"), sensitive, eventAt]);
    await owner.query(`INSERT INTO palonex_private.identity_mail
      (id,user_id,kind,digest,payload,expires_at,email_version,request_id,terminal_at,terminal_outcome)
      VALUES (gen_random_uuid(),$1,'reset',gen_random_uuid()::text,$2,now()+interval '1 hour',0,gen_random_uuid(),now(),'failed')`, [account, sensitive]);
    await owner.query(`INSERT INTO palonex_private.identity_mail
      (id,user_id,kind,digest,payload,expires_at,email_version,request_id,terminal_at,terminal_outcome,consumed_at)
      VALUES (gen_random_uuid(),$1,'change_notice',gen_random_uuid()::text,NULL,now()+interval '1 hour',0,gen_random_uuid(),now(),'cancelled',now())`, [account]);
    await owner.query(`INSERT INTO palonex_private.identity_mail
      (id,user_id,kind,digest,payload,expires_at,email_version,request_id)
      VALUES (gen_random_uuid(),$1,'changed_new',gen_random_uuid()::text,$2,now()+interval '1 hour',0,gen_random_uuid())`, [account, sensitive]);

    const first = await accountActivity(account, staff, cursorOptions, 4);
    assert.equal(first.events.length, 4);
    assert.equal(first.events[0].outcome, "provider_accepted");
    assert.equal(first.events[0].at, eventAt);
    assert.ok(first.nextCursor);
    await assert.rejects(accountActivity(other, staff, cursorOptions, 4, first.nextCursor), { status: 400 });
    await assert.rejects(accountActivity(account, differentStaff, cursorOptions, 4, first.nextCursor), { status: 400 });
    await assert.rejects(accountActivity(account, staff, { actor: "staff" }, 4, first.nextCursor), { status: 400 });
    await assert.rejects(accountActivity(account, staff, {}, 4, first.nextCursor + "X"), { status: 400 });
    const future = Date.now() + 16 * 60_000;
    const clock = mock.method(Date, "now", () => future);
    try { await assert.rejects(accountActivity(account, staff, {}, 4, first.nextCursor), { status: 400 }); }
    finally { clock.mock.restore(); }

    await owner.query(`INSERT INTO palonex_private.account_security_audit
      (target_id,actor_id,actor_type,action,outcome,request_id)
      VALUES ($1,$2,'staff','revoke_sessions','denied',gen_random_uuid())`, [account, staff]);
    const events = [...first.events];
    let cursor = first.nextCursor;
    for (let page = 0; cursor && page < 8; page++) {
      const next = await accountActivity(account, staff, cursorOptions, 4, cursor);
      events.push(...next.events);
      cursor = next.nextCursor ?? "";
    }
    assert.equal(cursor, "");
    assert.equal(events.length, 19);
    assert.equal(new Set(events.map(event => event.key)).size, 19);
    assert.equal(events.filter(event => event.title === "Account reactivated").length, 0);
    assert.equal(events.filter(event => event.action === "reactivate").length, 1);
    assert.equal(events.filter(event => event.action === "legacy_suspended").length, 1);
    assert.equal(events.at(-1)?.action, "registered");
    assert.equal(events.at(-1)?.actor, "unavailable");
    assert.equal((await accountActivity(account, staff, { category: "notifications", outcome: "cancelled" }, 20)).events.length, 1);
    assert.equal((await accountActivity(account, staff, { category: "email", search: "verification email", actor: "staff",
      from: "2024-04-12", to: "2024-04-12" }, 20)).events[0].action, "resend_verification");
    assert.equal((await accountActivity(account, staff, { source: "legacy_lifecycle" }, 20)).events.length, 1);
    assert.equal((await accountActivity(account, staff, { search: "'; DROP TABLE example; --" }, 20)).events.length, 0);
    assert.equal((await accountActivity(third, staff, {}, 20)).events.length, 0);
    await owner.query(`INSERT INTO palonex_private.account_security_audit
      (target_id,actor_id,actor_type,action,outcome,request_id,created_at)
      VALUES ($1,$2,'staff','revoke_sessions','denied',gen_random_uuid(),'2024-04-11T10:00:00Z')`, [account, staff]);
    assert.equal((await accountActivity(account, staff, {}, 25)).events.length, 21);
    assert.ok(!activityFilters.safeParse({ from: "2020-01-01", to: "2022-01-01" }).success);
    assert.ok(!activityFilters.safeParse({ from: "0000-01-01", to: "0000-01-01" }).success);
    const unknown = projectActivitySummary({ source_rank: 2, sort_id: audit.id, action: "new_migration_action",
      at: eventAt, actor: "system", outcome: "recorded", actor_reference: sensitive,
      request_id: null, reason: sensitive, affected_sessions: null });
    assert.equal(unknown.action, "unknown");
    assert.equal(unknown.title, "Account event");
    assert.ok(!JSON.stringify(unknown).includes(sensitive));

    const detail = await accountActivityDetail(account, `2:${audit.id}`);
    assert.equal(detail.actorReference, staff);
    assert.equal(detail.reason, "Security policy requirement");
    assert.equal(detail.requestId, request);
    const legacy = await accountActivityDetail(account, events.find(event => event.action === "legacy_suspended")!.key);
    assert.equal(legacy.actorReference, null);
    assert.equal(legacy.reason, null);
    assert.equal(legacy.requestId, null);
    await assert.rejects(accountActivityDetail(other, detail.key), { status: 404 });
    const queue = await accountNotificationStatus(account);
    assert.deepEqual(queue.mail.map(item => item.state).sort(), ["cancelled", "failed", "provider_accepted", "queued"]);
    for (const value of [sensitive, `${account}@example.test`, "actor_reference", "terminal_outcome", "digest", "payload", "lease"]) {
      assert.ok(!JSON.stringify({ events, detail, legacy, queue }).includes(value), "Activity projection exposed a private field.");
    }

    await assert.rejects(getDatabase().query("UPDATE palonex_private.account_security_audit SET outcome='denied' WHERE id=$1", [audit.id]), { code: "42501" });
    const schema = await owner.query(`SELECT NOT EXISTS (SELECT 1 FROM pg_constraint
      WHERE conrelid='palonex_private.identity_audit'::regclass AND contype='f'
        AND confrelid='palonex_private.identity_user'::regclass) AS independent`);
    assert.equal(schema.rows[0].independent, true);
    await assert.rejects(getDatabase().query("DELETE FROM palonex_private.identity_audit WHERE user_id=$1", [account]), { code: "42501" });
    await owner.query(`UPDATE palonex_private.identity_user SET status='soft_deleted',deleted_at=now(),deleted_by=$2 WHERE id=$1`, [account, staff]);
    await assert.rejects(accountActivity(account, staff, {}, 20), { status: 404 });
    await assert.rejects(accountActivityDetail(account, detail.key), { status: 404 });
    await assert.rejects(accountNotificationStatus(account), { status: 404 });
  } finally {
    await owner.query("DELETE FROM palonex_private.identity_user WHERE id=ANY($1::text[])", [[account, other, third]]);
    await owner.query("DELETE FROM palonex_private.account_security_audit WHERE target_id=$1", [account]);
    await owner.query("DELETE FROM palonex_private.identity_audit WHERE user_id=$1", [account]);
    await owner.end();
    await getDatabase().end();
  }
});
