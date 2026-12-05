import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { consentVersion } from "../../features/identity/schema.ts";
import { getDatabase, transaction } from "../../lib/server/database.ts";
import { currentIdentity, identityAuth, identityAuthInTransaction, limitIdentity, requireIdentity } from "../../lib/server/identity-auth.ts";
import { manageLifecycle } from "../../lib/server/account-lifecycle.ts";
import { identityListing } from "../../lib/server/identity-admin.ts";
import { consumeIdentityLink, deliverIdentityMail, enqueueIdentityEmail, lockResetTarget } from "../../lib/server/identity-mail.ts";

const url = process.env.TEST_DATABASE_URL;
if (!url || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("Use a dedicated local TEST_DATABASE_URL.");
process.env.DATABASE_URL = url;
process.env.APP_ORIGIN = "https://identity.example.test";
process.env.PUBLIC_AUTH_SECRET = randomUUID().repeat(2);
const db = getDatabase();
const email = `${randomUUID()}@example.test`;
const password = `First-passphrase-${randomUUID()}`;
const nextPassword = `Reset-passphrase-${randomUUID()}`;
const actor = randomUUID();
const staffSession = randomUUID();
after(async () => {
  try {
    await db.query("DELETE FROM palonex_private.identity_user WHERE email=$1", [email]);
    await db.query("DELETE FROM palonex_private.admin_user WHERE id=$1", [actor]);
  }
  finally { await db.end(); }
});

test("verified identity, durable email, single-use links, recovery and audited suspension", async () => {
  const auth = identityAuth().api;
  const created = await auth.signUpEmail({ body: {
    name: "Identity Fixture", email, password, consentVersion, consentedAt: new Date(),
  } });
  assert.equal(created.token, null);
  assert.equal(created.user.emailVerified, false);
  const id = created.user.id;
  const loginResponse = (value: string) => auth.signInEmail({ body: { email, password: value }, asResponse: true });
  assert.equal((await loginResponse(password)).status, 403);
  await auth.sendVerificationEmail({ body: { email } });
  const firstFailure = await deliverIdentityMail({ async send() { throw new Error("Synthetic send failure"); } }, "sender@example.test");
  assert.deepEqual(firstFailure, { sent: 0, failed: 1 });
  await db.query("UPDATE palonex_private.identity_mail SET available_at=now() WHERE user_id=$1", [id]);
  let emailed = "";
  const send = { async send(message: { text: string; to: string }) {
    assert.equal(message.to, email);
    emailed = message.text.split("\n")[2];
  } };
  assert.deepEqual(await deliverIdentityMail(send, "sender@example.test"), { sent: 1, failed: 0 });
  const expiredVerify = new URL(emailed).hash.slice(1);
  assert.deepEqual(await deliverIdentityMail(send, "sender@example.test"), { sent: 0, failed: 0 });
  await db.query("UPDATE palonex_private.identity_mail SET expires_at=now()-interval '1 second' WHERE user_id=$1", [id]);
  await assert.rejects(consumeIdentityLink("verify", expiredVerify), { status: 400 });
  await auth.sendVerificationEmail({ body: { email } });
  assert.deepEqual(await deliverIdentityMail(send, "sender@example.test"), { sent: 1, failed: 0 });
  const verifyLink = new URL(emailed).hash.slice(1);
  const results = await Promise.allSettled([consumeIdentityLink("verify", verifyLink), consumeIdentityLink("verify", verifyLink)]);
  const available = results.find(result => result.status === "fulfilled");
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  assert.ok(available?.status === "fulfilled");
  assert.equal((await auth.verifyEmail({ query: { token: available.value }, asResponse: true })).status, 200);
  const response = await loginResponse(password);
  assert.equal(response.status, 200);
  const cookie = response.headers.getSetCookie().find(value => value.includes("session_token="))!;
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /; Secure/i);
  assert.match(cookie, /SameSite=Lax/i);
  const session = new Headers({ Cookie: cookie.split(";")[0] });
  assert.equal((await currentIdentity(session))?.id, id);
  await assert.rejects(requireIdentity(session, "intern"), { status: 403 });
  await db.query("INSERT INTO palonex_private.identity_role (user_id,role) VALUES ($1,'intern')", [id]);
  assert.equal((await requireIdentity(session, "intern")).id, id);
  assert.equal(await currentIdentity(new Headers({ Cookie: cookie.split(";")[0].replace("palonex-public", "palonex-admin") })), null);

  await auth.requestPasswordReset({ body: { email } });
  assert.deepEqual(await deliverIdentityMail(send, "sender@example.test"), { sent: 1, failed: 0 });
  const resetLink = new URL(emailed).hash.slice(1);
  const consumeReset = (link: string) => transaction(async client => {
    const { id: target } = await lockResetTarget(client, link);
    const token = await consumeIdentityLink("reset", link, client, target);
    assert.ok(!(await client.query("SELECT identifier FROM palonex_private.identity_verification")).rows.some(row => row.identifier.includes(token)));
    const result = await identityAuthInTransaction(client).api.resetPassword({ body: { token, newPassword: nextPassword } });
    assert.equal(result.status, true);
  });
  await consumeReset(resetLink);
  await assert.rejects(consumeReset(resetLink), { status: 400 });
  assert.equal(await currentIdentity(session), null);
  assert.equal((await loginResponse(password)).status, 401);
  assert.equal((await loginResponse(nextPassword)).status, 200);

  await auth.requestPasswordReset({ body: { email } });
  assert.deepEqual(await deliverIdentityMail(send, "sender@example.test"), { sent: 1, failed: 0 });
  await db.query("UPDATE palonex_private.identity_mail SET expires_at=now()-interval '1 second' WHERE user_id=$1 AND consumed_at IS NULL", [id]);
  await assert.rejects(consumeReset(new URL(emailed).hash.slice(1)), { status: 400 });

  await db.query(`INSERT INTO palonex_private.admin_user (id,name,email,"emailVerified","createdAt","updatedAt")
    VALUES ($1,'Lifecycle Fixture',$2,true,now(),now())`, [actor, `${actor}@example.test`]);
  await db.query("INSERT INTO palonex_private.admin_staff (user_id,account_role) VALUES ($1,'lifecycle')", [actor]);
  await db.query(`INSERT INTO palonex_private.admin_session (id,token,"userId","createdAt","updatedAt","expiresAt",reauthenticated_at)
    VALUES ($1,$2,$3,now(),now(),now()+interval '1 hour',now())`, [staffSession, randomUUID(), actor]);
  const staff = { id: actor, name: "Lifecycle Fixture", sessionId: staffSession };
  const request = new Request(process.env.APP_ORIGIN!);
  await manageLifecycle(request, staff, id, "suspend", 0, "policy_requirement", randomUUID());
  assert.equal((await db.query('SELECT 1 FROM palonex_private.identity_session WHERE "userId"=$1', [id])).rowCount, 0);
  assert.equal((await identityListing(id, 1)).items[0].status, "suspended");
  const pending = await db.query<{ id: string }>(
    "SELECT id FROM palonex_private.identity_mail WHERE user_id=$1 AND kind='lifecycle_suspended' AND consumed_at IS NULL", [id]);
  await manageLifecycle(request, staff, id, "recover", 1, "policy_requirement", randomUUID());
  const recovery = await db.query<{ id: string }>(
    "SELECT id FROM palonex_private.identity_mail WHERE user_id=$1 AND kind='lifecycle_recovery' AND consumed_at IS NULL", [id]);
  await db.query("UPDATE palonex_private.admin_staff SET account_role='manager' WHERE user_id=$1", [actor]);
  await db.query("UPDATE palonex_private.admin_staff SET account_role='lifecycle' WHERE user_id=$1", [actor]);
  let staleSends = 0;
  assert.deepEqual(await deliverIdentityMail({ async send() { staleSends++; } }, "sender@example.test",
    { jobId: recovery.rows[0].id, kind: "lifecycle_recovery" }), { sent: 0, failed: 0 });
  assert.equal(staleSends, 0);
  assert.equal((await db.query("SELECT terminal_outcome FROM palonex_private.identity_mail WHERE id=$1", [recovery.rows[0].id])).rows[0].terminal_outcome, "cancelled");
  await manageLifecycle(request, staff, id, "reactivate", 1, "policy_requirement", randomUUID());
  assert.deepEqual(await deliverIdentityMail({ async send() { assert.fail("Obsolete suspension should not send."); } },
    "sender@example.test", { jobId: pending.rows[0].id, kind: "lifecycle_suspended" }), { sent: 0, failed: 0 });
  const lifecycleAttempts: { to: string; key: string }[] = [];
  const lifecycleProvider = { async send(message: { to: string }, key: string) {
    lifecycleAttempts.push({ to: message.to, key });
    if (lifecycleAttempts.length === 1) throw new Error("Synthetic lifecycle delivery failure.");
  } };
  assert.deepEqual(await deliverIdentityMail(lifecycleProvider, "sender@example.test"), { sent: 0, failed: 1 });
  assert.equal((await identityListing(id, 1)).items[0].status, "active");
  await db.query("UPDATE palonex_private.identity_mail SET available_at=now() WHERE user_id=$1 AND kind='lifecycle_active'", [id]);
  assert.deepEqual(await deliverIdentityMail(lifecycleProvider, "sender@example.test"), { sent: 1, failed: 0 });
  assert.deepEqual(await deliverIdentityMail(lifecycleProvider, "sender@example.test"), { sent: 0, failed: 0 });
  assert.equal(lifecycleAttempts.length, 2);
  assert.deepEqual(lifecycleAttempts[1], lifecycleAttempts[0]);
  assert.equal(lifecycleAttempts[0].to, email);
  assert.deepEqual((await db.query("SELECT previous_status,new_status FROM palonex_private.identity_audit WHERE user_id=$1 ORDER BY id", [id])).rows,
    [{ previous_status: "active", new_status: "suspended" }, { previous_status: "suspended", new_status: "active" }]);
});

test("resend throttling is shared through PostgreSQL", async () => {
  const request = new Request("https://identity.example.test");
  const subject = randomUUID();
  for (let attempt = 0; attempt < 3; attempt++) await limitIdentity(request, "resend", subject);
  await assert.rejects(limitIdentity(request, "resend", subject), { status: 429 });
});

test("selected delivery only claims the specified eligible verification job", async () => {
  const fixtureIds: string[] = [];
  async function createJob(kind: "verify" | "reset") {
    const address = `${randomUUID()}@example.test`;
    const { user } = await identityAuth().api.signUpEmail({
      body: { name: "Selected Mail Fixture", email: address, password, consentVersion, consentedAt: new Date() },
    });
    fixtureIds.push(user.id);
    await enqueueIdentityEmail(kind, user.id, "synthetic-auth-token");
    const { rows: [job] } = await db.query<{ id: string }>(
      "SELECT id FROM palonex_private.identity_mail WHERE user_id=$1", [user.id],
    );
    return { id: job.id, address };
  }

  try {
    const other = await createJob("verify");
    const reset = await createJob("reset");
    const expired = await createJob("verify");
    const selected = await createJob("verify");
    await db.query("UPDATE palonex_private.identity_mail SET expires_at=now() WHERE id=$1", [expired.id]);

    const attempts: { to: string; key: string }[] = [];
    const provider = {
      async send(message: { to: string }, key: string) {
        attempts.push({ to: message.to, key });
        if (attempts.length === 1) throw new Error("Synthetic provider failure");
      },
    };
    const run = (verificationJobId: string) => deliverIdentityMail(provider, "sender@example.test", { jobId: verificationJobId, kind: "verify" });
    for (const id of [randomUUID(), reset.id, expired.id]) {
      assert.deepEqual(await run(id), { sent: 0, failed: 0 });
    }
    assert.deepEqual(attempts, []);
    assert.deepEqual(await run(selected.id), { sent: 0, failed: 1 });
    assert.deepEqual(await run(selected.id), { sent: 0, failed: 0 });
    await db.query("UPDATE palonex_private.identity_mail SET available_at=now() WHERE id=$1", [selected.id]);

    const results = await Promise.all([run(selected.id), run(selected.id)]);
    assert.equal(results.reduce((total, result) => total + result.sent, 0), 1);
    assert.ok(results.every(result => result.failed === 0));
    assert.deepEqual(await run(selected.id), { sent: 0, failed: 0 });
    assert.deepEqual(attempts, Array.from({ length: 2 }, () => ({ to: selected.address, key: `identity-${selected.id}` })));

    const { rows } = await db.query(`
      SELECT attempts, sent_at IS NOT NULL AS sent, lease IS NULL AS released
      FROM palonex_private.identity_mail WHERE id=ANY($1::uuid[])`, [[other.id, reset.id, expired.id]]);
    assert.deepEqual(rows, Array.from({ length: 3 }, () => ({ attempts: 0, sent: false, released: true })));
  } finally {
    await db.query("DELETE FROM palonex_private.identity_user WHERE id=ANY($1::text[])", [fixtureIds]);
  }
});

test("concurrent workers send once and skip expired or already-verified verification jobs", async () => {
  const account = await identityAuth().api.signUpEmail({ body: {
    name: "Concurrent mail fixture", email: `${randomUUID()}@example.test`, password, consentVersion, consentedAt: new Date(),
  } });
  const id = account.user.id;
  const claimed: string[] = [];
  const provider = { async send(_message: unknown, key: string) { claimed.push(key); } };
  try {
    await enqueueIdentityEmail("verify", id, "Synthetic verification token");
    await db.query('UPDATE palonex_private.identity_user SET "emailVerified"=true WHERE id=$1',[id]);
    assert.deepEqual(await deliverIdentityMail(provider,"sender@example.test"),{sent:0,failed:0});
    await db.query('UPDATE palonex_private.identity_user SET "emailVerified"=false WHERE id=$1',[id]);
    await db.query("UPDATE palonex_private.identity_mail SET expires_at=now()-interval '1 second' WHERE user_id=$1",[id]);
    assert.deepEqual(await deliverIdentityMail(provider,"sender@example.test"),{sent:0,failed:0});
    assert.equal(claimed.length,0);
    await enqueueIdentityEmail("verify", id, "New synthetic verification token");
    const attempts = await Promise.all([
      deliverIdentityMail(provider,"sender@example.test"),deliverIdentityMail(provider,"sender@example.test"),
    ]);
    assert.equal(attempts.reduce((sum,row)=>sum+row.sent,0),1);
    assert.equal(claimed.length,1);
  } finally {
    await db.query("DELETE FROM palonex_private.identity_user WHERE id=$1",[id]);
  }
});

test("mail delivery pins the encrypted recipient and version, and terminal rejections never retry", async () => {
  const address = `${randomUUID()}@example.test`;
  const moved = `${randomUUID()}@example.test`;
  const { user } = await identityAuth().api.signUpEmail({ body: {
    name: "Pinned Recipient Fixture", email: address, password, consentVersion, consentedAt: new Date(),
  } });
  const id = user.id;
  const { queueBoundMail } = await import("../../lib/server/identity-mail.ts");
  const { PermanentMailFailure } = await import("../../lib/server/notifications.ts");
  const delivered: { to: string; text: string }[] = [];
  const provider = { async send(message: { to: string; text: string }) { delivered.push(message); } };
  try {
    await enqueueIdentityEmail("verify", id, "synthetic-verification-value");
    const { rows: [job] } = await db.query<{ id: string }>("SELECT id FROM palonex_private.identity_mail WHERE user_id=$1", [id]);
    await db.query("UPDATE palonex_private.identity_user SET email=$2,email_version=1 WHERE id=$1", [id, moved]);
    assert.deepEqual(await deliverIdentityMail(provider, "sender@example.test", { jobId: job.id, kind: "verify" }), { sent: 0, failed: 0 });
    assert.equal(delivered.length, 0);
    const { rows: [cancelled] } = await db.query("SELECT payload, consumed_at IS NOT NULL AS cancelled FROM palonex_private.identity_mail WHERE id=$1", [job.id]);
    assert.deepEqual(cancelled, { payload: null, cancelled: true });

    const refreshed = { id, email: moved, email_version: 1, reset_generation: "0" };
    const [oldNotice, newNotice, confirmation] = await transaction(async client => [
      await queueBoundMail(client, refreshed, "changed_old", address, randomUUID()),
      await queueBoundMail(client, refreshed, "changed_new", moved, randomUUID()),
      await queueBoundMail(client, refreshed, "change", address, randomUUID()),
    ]);
    for (const notice of [oldNotice, newNotice]) {
      assert.deepEqual(await deliverIdentityMail(provider, "sender@example.test", notice), { sent: 1, failed: 0 });
    }
    assert.deepEqual(delivered.map(entry => entry.to), [address, moved]);
    assert.ok(delivered.every(entry => !entry.text.includes("#")));
    let attempts = 0;
    const rejecting = { async send() { attempts++; throw new PermanentMailFailure("Synthetic permanent failure"); } };
    assert.deepEqual(await deliverIdentityMail(rejecting, "sender@example.test", confirmation), { sent: 0, failed: 1 });
    assert.deepEqual(await deliverIdentityMail(rejecting, "sender@example.test", confirmation), { sent: 0, failed: 0 });
    assert.equal(attempts, 1);
    await db.query("UPDATE palonex_private.identity_mail SET expires_at=clock_timestamp() WHERE id=$1", [confirmation.jobId]);
    await deliverIdentityMail(provider, "sender@example.test", confirmation);
    const { rows: [audit] } = await db.query("SELECT count(*)::int AS count FROM palonex_private.account_security_audit WHERE target_id=$1", [id]);
    assert.equal(audit.count, 3);
  } finally { await db.query("DELETE FROM palonex_private.identity_user WHERE id=$1", [id]); }
});
