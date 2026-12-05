import assert from "node:assert/strict";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import pg from "pg";
import { hashPassword } from "better-auth/crypto";

const fixture = new URL(process.env.REGISTRATION_TEST_DATABASE_URL ?? "postgresql://127.0.0.1/invalid");
assert.ok(
  fixture.protocol === "postgresql:" && fixture.hostname === "127.0.0.1" && fixture.port
    && fixture.pathname === "/palonex_registration_regression" && !fixture.search && !fixture.hash
    && fixture.username === "palonex",
  "Supply the dedicated local palonex_registration_regression database as palonex.",
);

const origin = "http://127.0.0.1:3101";
const secret = randomUUID();
const staffSecret = randomUUID();
const fixtureToken = randomUUID();
const cronSecret = randomUUID();
const runtime = new URL(fixture);
runtime.username = "palonex_runtime";
runtime.password = `fixture-db-password-${randomUUID()}`;
const owner = new pg.Client({ connectionString: fixture.href });
let server: ChildProcess | undefined;
let output = "";

before(async () => {
  await owner.connect();
  const role = new pg.Client({ connectionString: runtime.href });
  await role.connect();
  try {
    const { rows } = await role.query(`
      SELECT current_user = 'palonex_runtime' AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls)
        AND has_table_privilege('palonex_private.identity_user', 'INSERT')
        AND has_table_privilege('palonex_private.identity_mail', 'INSERT') AS restricted
      FROM pg_roles WHERE rolname = current_user`);
    assert.equal(rows[0]?.restricted, true);
  } finally {
    await role.end();
  }

  await startServer(false);
});

async function startServer(mailEnabled: boolean) {
  output = "";
  server = spawn(process.execPath, ["--import", "./tests/helpers/mock-resend.mjs", "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "3101"], {
    env: {
      ...process.env,
      NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1",
      APP_ORIGIN: origin, PUBLIC_AUTH_SECRET: secret, BETTER_AUTH_SECRET: staffSecret,
      DATABASE_URL: runtime.href, DATABASE_URL_UNPOOLED: "", DATABASE_POOL_MAX: "2",
      VERCEL: "", VERCEL_ENV: "", NEON_RUNTIME_HOST: "",
      MAIL_WORKERS_ENABLED: String(mailEnabled), CRON_SECRET: cronSecret,
      RESEND_API_KEY: "local-test-key", IDENTITY_EMAIL_FROM: "no-reply@example.test",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  for (const stream of [server.stdout, server.stderr]) stream?.on("data", chunk => { output += chunk.toString(); });
  await waitFor(() => output.includes("Ready in"), "Next.js startup");
  const health = await fetch(origin + "/api/health/database", { headers: { Authorization: `Bearer ${cronSecret}` }, signal: AbortSignal.timeout(5000) });
  assert.equal(health.status, 200);
}

async function stopServer() {
  if (server?.exitCode === null && server.signalCode === null) {
    const exited = once(server, "exit");
    server.kill();
    await exited;
  }
}

after(async () => {
  try { await stopServer(); }
  finally { await owner.end(); }
});

async function waitFor<T>(read: () => T | undefined, description: string): Promise<T> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline && server?.exitCode === null) {
    const result = read();
    if (result) return result;
    await delay(25);
  }
  throw new Error(`Timed out waiting for ${description}.`);
}

function post(operation: string, body: object, cookie = `fixture_token=${fixtureToken}`) {
  return fetch(origin + "/api/identity/" + operation, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
}

function registration() {
  const email = `${randomUUID()}@example.test`;
  const password = `Fixture passphrase ${randomUUID()}`;
  return { email, password, confirmation: password, name: "Registration Fixture", consent: true, website: "" };
}

async function withoutInsert(table: "identity_user" | "identity_mail" | "account_security_audit", run: () => Promise<void>) {
  await owner.query(`REVOKE INSERT ON palonex_private.${table} FROM palonex_runtime`);
  try {
    await run();
  } finally {
    await owner.query(`GRANT INSERT ON palonex_private.${table} TO palonex_runtime`);
  }
}

async function expectRegistrationFailure(input: ReturnType<typeof registration>, stage: string, authStatus?: number) {
  const start = output.length;
  const response = await post("register", input);
  const body = await response.text();
  assert.equal(response.status, 503);
  const line = await waitFor(
    () => output.slice(start).split(/\r?\n/).slice(0, -1).find(entry => entry.includes('"event":"identity.registration_failed"')),
    "the structured registration diagnostic",
  );
  for (const privateValue of [input.email, input.password, secret, staffSecret, fixtureToken, runtime.password, runtime.href, fixture.href,
    "permission denied", "identity_user", "identity_mail"]) {
    assert.ok(!body.includes(privateValue) && !output.includes(privateValue), "Client and server output must redact private details.");
  }
  assert.deepEqual(JSON.parse(body), { error: "Service temporarily unavailable. Please try again." });
  const event = JSON.parse(line);
  assert.equal(event.stage, stage);
  assert.equal(event.errorName, "DatabaseError");
  assert.equal(event.sqlState, "42501");
  assert.equal(event.authStatus, authStatus);
  assert.equal(event.status, 503);
}

test("the built endpoint logs SQLSTATE when Better Auth masks a denied user INSERT as 422", async () => {
  const input = registration();
  await withoutInsert("identity_user", () => expectRegistrationFailure(input, "signup", 422));
  const result = await owner.query("SELECT id FROM palonex_private.identity_user WHERE email=$1", [input.email]);
  assert.equal(result.rowCount, 0);
});

test("resend repairs a failed verification enqueue for the original account", async () => {
  const input = registration();
  await withoutInsert("identity_mail", () => expectRegistrationFailure(input, "verification_queue"));

  const users = () => owner.query('SELECT id,"emailVerified" FROM palonex_private.identity_user WHERE email=$1', [input.email]);
  const before = (await users()).rows;
  assert.equal(before.length, 1);
  assert.equal(before[0].emailVerified, false);
  const id = before[0].id;
  const credentials = () => owner.query(
    `SELECT id FROM palonex_private.identity_account WHERE "userId"=$1 AND "providerId"='credential'`, [id],
  );
  const originalCredentials = await credentials();
  assert.equal(originalCredentials.rowCount, 1);
  const jobs = () => owner.query(`
    SELECT id, consumed_at IS NULL AND payload IS NOT NULL AND expires_at > now()
      AND sent_at IS NULL AND attempts = 0 AND available_at <= now() AS usable
    FROM palonex_private.identity_mail WHERE user_id=$1 AND kind='verify'`, [id]);
  assert.equal((await jobs()).rowCount, 0);

  const resend = await post("resend", { email: input.email });
  assert.equal(resend.status, 202);
  assert.deepEqual((await users()).rows, before);
  assert.deepEqual((await credentials()).rows, originalCredentials.rows);
  const current = await jobs();
  assert.equal(current.rowCount, 1);
  assert.equal(current.rows[0].usable, true);

  const { stdout } = await promisify(execFile)(process.execPath, [
    "--conditions=react-server", "tests/helpers/read-identity-test-link.ts", input.email, "verify",
  ], { env: { ...process.env, APP_ORIGIN: origin, PUBLIC_AUTH_SECRET: secret, TEST_DATABASE_URL: fixture.href,
    VERCEL: "", VERCEL_ENV: "" } });
  const link = new URL(stdout).hash.slice(1);
  assert.ok(/^[A-Za-z0-9_-]{43}$/.test(link), "Expected an opaque verification fixture token.");
  const verification = await post("verify", { link });
  assert.equal(verification.status, 200);
  assert.ok(!(await verification.text()).includes(link) && !output.includes(link), "Verification must not echo the fixture token.");
  assert.deepEqual((await users()).rows, [{ id, emailVerified: true }]);
  assert.equal((await jobs()).rows[0].usable, false);
});

test("reset generation and credentials, link, sessions and audit commit or roll back together", async () => {
  const input = registration();
  const actor = randomUUID();
  const staffEmail = `${actor}@example.test`;
  const staffPassword = randomUUID();
  const target = randomUUID();
  const newPassword = `Replacement ${randomUUID()}`;
  const sessionCookie = (response: Response) => {
    const cookie = response.headers.getSetCookie().find(value => value.includes("session_token="));
    assert.ok(cookie);
    return cookie.split(";")[0];
  };
  const state = async () => (await owner.query(`SELECT reset_required AS required,reset_generation::int AS generation
    FROM palonex_private.identity_user WHERE id=$1`, [target])).rows[0];
  const sessions = async () => (await owner.query('SELECT 1 FROM palonex_private.identity_session WHERE "userId"=$1', [target])).rowCount;
  const auditCount = async () => (await owner.query(`SELECT 1 FROM palonex_private.account_security_audit WHERE target_id=$1
    AND action IN ('revoke_sessions','require_password_reset','complete_password_reset')`, [target])).rowCount;
  const login = (password = input.password) => post("login", { email: input.email, password });
  const status = (cookie: string) => fetch(origin + "/api/identity/session", { headers: { Cookie: cookie } });
  async function recoveryLink() {
    assert.equal((await post("forgot", { email: input.email })).status, 202);
    const { stdout } = await promisify(execFile)(process.execPath, [
      "--conditions=react-server", "tests/helpers/read-identity-test-link.ts", input.email, "reset",
    ], { env: { ...process.env, APP_ORIGIN: origin, PUBLIC_AUTH_SECRET: secret, TEST_DATABASE_URL: fixture.href } });
    return new URL(stdout).hash.slice(1);
  }
  const reset = (link: string) => post("reset", { link, password: newPassword, confirmation: newPassword });
  const staffPost = (path: string, body: object, cookie?: string) => fetch(origin + "/api/admin/" + path, {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(10_000),
  });
  try {
    await owner.query(`INSERT INTO palonex_private.admin_user (id,name,email,"emailVerified","createdAt","updatedAt")
      VALUES ($1,'Admin Fixture',$2,true,now(),now())`, [actor, staffEmail]);
    await owner.query(`INSERT INTO palonex_private.admin_account
      (id,"accountId","providerId","userId",password,"createdAt","updatedAt")
      VALUES ($1,$2,'credential',$2,$3,now(),now())`, [randomUUID(), actor, await hashPassword(staffPassword)]);
    await owner.query("INSERT INTO palonex_private.admin_staff (user_id,account_role) VALUES ($1,'security')", [actor]);
    await owner.query(`INSERT INTO palonex_private.identity_user
      (id,name,email,"emailVerified","createdAt","updatedAt","consentVersion","consentedAt")
      VALUES ($1,'Public Fixture',$2,true,now(),now(),'test',now())`, [target, input.email]);
    const originalHash = await hashPassword(input.password);
    await owner.query(`INSERT INTO palonex_private.identity_account
      (id,"accountId","providerId","userId",password,"createdAt","updatedAt")
      VALUES ($1,$2,'credential',$2,$3,now(),now())`, [randomUUID(), target, originalHash]);

    const signedIn = await staffPost("session", { email: staffEmail, password: staffPassword });
    assert.equal(signedIn.status, 200);
    const staff = sessionCookie(signedIn);
    const action = (action: "require_password_reset" | "revoke_sessions") =>
      staffPost("accounts", { action, id: target, reason: "suspected_compromise" }, staff);
    assert.equal((await staffPost("accounts", { action: "reauthenticate", password: staffPassword }, staff)).status, 200);
    const publicCookie = sessionCookie(await login());
    const { rows: [priorSession] } = await owner.query<{ id: string; token: string }>(
      'SELECT id,token FROM palonex_private.identity_session WHERE "userId"=$1', [target]);
    assert.equal((await login()).status, 200);
    assert.equal(await sessions(), 2);
    await withoutInsert("account_security_audit", async () => {
      assert.equal((await action("revoke_sessions")).status, 503);
      assert.equal(await sessions(), 2);
      assert.equal(await auditCount(), 0);
    });
    const olderLink = await recoveryLink();
    const { rows: [olderJob] } = await owner.query<{ id: string; payload: string }>(
      "SELECT id,payload FROM palonex_private.identity_mail WHERE user_id=$1 AND kind='reset' AND consumed_at IS NULL", [target]);
    const applied = await Promise.all([action("require_password_reset"), action("require_password_reset")]);
    assert.deepEqual(applied.map(result => result.status), [200, 200]);
    const effects = await Promise.all(applied.map(async result => (await result.json()).affectedSessions as number));
    assert.deepEqual(effects.sort(), [0, 2]);
    assert.deepEqual(await state(), { required: true, generation: 2 });
    assert.equal(await sessions(), 0);
    assert.deepEqual(await (await status(publicCookie)).json(), { authenticated: false });
    const blocked = await login();
    assert.equal(blocked.status, 401);
    assert.equal(blocked.headers.getSetCookie().length, 0);
    assert.deepEqual(await blocked.json(), { error: "Invalid email or password." });
    assert.equal(await sessions(), 0);
    assert.equal((await reset(olderLink)).status, 400);
    // Model a stale job surviving cleanup so generation validation is tested independently.
    await owner.query("UPDATE palonex_private.identity_mail SET consumed_at=NULL,payload=$2 WHERE id=$1",
      [olderJob.id, olderJob.payload]);
    assert.equal((await reset(olderLink)).status, 400);
    assert.deepEqual(await state(), { required: true, generation: 2 });

    const freshLink = await recoveryLink();
    await owner.query("UPDATE palonex_private.identity_mail SET expires_at=clock_timestamp()-interval '1 second' WHERE user_id=$1 AND consumed_at IS NULL", [target]);
    assert.equal((await reset(freshLink)).status, 400);
    await owner.query("UPDATE palonex_private.identity_mail SET expires_at=clock_timestamp()+interval '1 minute' WHERE user_id=$1 AND consumed_at IS NULL", [target]);
    // Simulate a surviving pre-existing session to exercise the shared guard and the reset rollback independently.
    await owner.query(`INSERT INTO palonex_private.identity_session
      (id,token,"userId","createdAt","updatedAt","expiresAt")
      VALUES ($1,$2,$3,now(),now(),now()+interval '1 hour')`, [priorSession.id, priorSession.token, target]);
    assert.deepEqual(await (await status(publicCookie)).json(), { authenticated: false });
    assert.equal((await post("profile", { name: "Fixture update" }, publicCookie)).status, 401);

    await owner.query('REVOKE UPDATE (password) ON palonex_private.identity_account FROM palonex_runtime');
    try { assert.equal((await reset(freshLink)).status, 503); }
    finally { await owner.query('GRANT UPDATE (password) ON palonex_private.identity_account TO palonex_runtime'); }

    await withoutInsert("account_security_audit", async () => {
      assert.equal((await reset(freshLink)).status, 503);
      assert.deepEqual(await state(), { required: true, generation: 2 });
      assert.equal(await sessions(), 1);
      assert.equal(await auditCount(), 2);
      const credential = await owner.query('SELECT 1 FROM palonex_private.identity_account WHERE "userId"=$1 AND password=$2', [target, originalHash]);
      assert.equal(credential.rowCount, 1);
    });

    const resets = await Promise.all([reset(freshLink), reset(freshLink)]);
    assert.deepEqual(resets.map(result => result.status).sort(), [200, 400]);
    assert.deepEqual(await state(), { required: false, generation: 2 });
    assert.equal(await sessions(), 0);
    assert.equal((await login()).status, 401);
    assert.equal((await login(newPassword)).status, 200);
    const { rows: [event] } = await owner.query(`SELECT actor_id,actor_type,action,outcome,reason_code
      FROM palonex_private.account_security_audit WHERE target_id=$1 AND action='complete_password_reset'`, [target]);
    assert.deepEqual(event, { actor_id: target, actor_type: "public", action: "complete_password_reset", outcome: "succeeded", reason_code: null });
    assert.equal(await auditCount(), 3);
    for (const value of [staffPassword, input.password, newPassword, olderLink, freshLink, priorSession.token, originalHash, publicCookie, staff]) {
      assert.ok(!output.includes(value), "Security logs must not expose private fixture values.");
    }
    const blocker = new pg.Client({ connectionString: fixture.href });
    await blocker.connect();
    try {
      async function race(first: "login" | "revoke") {
        await blocker.query("BEGIN");
        await blocker.query("SELECT 1 FROM palonex_private.identity_user WHERE id=$1 FOR UPDATE", [target]);
        let pendingLogin: Promise<Response> | undefined;
        let pendingRevoke: Promise<Response> | undefined;
        async function queue(operation: "login" | "revoke") {
          if (operation === "login") pendingLogin = login(newPassword);
          else pendingRevoke = action("revoke_sessions");
          const signature = operation === "login" ? "WHERE email=$1 FOR UPDATE" : "WHERE id=$1 AND status<>'soft_deleted' FOR UPDATE";
          const deadline = Date.now() + 4000;
          while (Date.now() < deadline) {
            const { rowCount } = await owner.query(`SELECT 1 FROM pg_stat_activity
              WHERE datname=current_database() AND usename='palonex_runtime'
                AND wait_event_type='Lock' AND strpos(query,$1)>0`, [signature]);
            if (rowCount) return;
            await delay(20);
          }
          throw new Error("Expected the requested operation to queue behind the public account lock.");
        }
        try {
          await queue(first);
          await queue(first === "login" ? "revoke" : "login");
        } finally {
          await blocker.query("ROLLBACK");
          await Promise.allSettled([pendingLogin, pendingRevoke]);
        }
        const [signedIn, revoked] = await Promise.all([pendingLogin, pendingRevoke]);
        assert.equal(signedIn?.status, 200);
        assert.equal(revoked?.status, 200);
        assert.ok(signedIn);
        return sessionCookie(signedIn);
      }
      assert.deepEqual(await (await status(await race("login"))).json(), { authenticated: false });
      assert.deepEqual(await (await status(await race("revoke"))).json(), { authenticated: true });
    } finally { await blocker.end(); }
  } finally {
    await owner.query("DELETE FROM palonex_private.identity_user WHERE id=$1", [target]);
    await owner.query("DELETE FROM palonex_private.admin_user WHERE id=$1", [actor]);
  }
});

test("email staff controls and public address changes preserve recipients and roll back on queue failure", async () => {
  const password = randomUUID();
  const target = randomUUID(), staff = randomUUID(), competing = randomUUID();
  const oldEmail = `${target}@example.test`;
  const staffEmail = `${staff}@example.test`;
  const competingEmail = `${competing}@example.test`;
  const proposed = `${randomUUID()}@example.test`;
  const superseded = `${randomUUID()}@example.test`;
  const cookieFrom = (response: Response) => {
    assert.equal(response.status, 200);
    const cookie = response.headers.getSetCookie().find(value => value.includes("session_token="));
    assert.ok(cookie);
    return cookie.split(";")[0];
  };
  const send = (path: string, body: object, cookie?: string) => fetch(origin + "/api/" + path, {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(10_000),
  });
  const login = (email: string, staff = false) => send(staff ? "admin/session" : "identity/login", { email, password });
  const accountStatus = async () => (await owner.query(`
    SELECT email,"emailVerified", email_version FROM palonex_private.identity_user WHERE id=$1`, [target])).rows[0];
  const readLink = async (email: string, kind: "verify" | "reset" | "change") => {
    const { stdout } = await promisify(execFile)(process.execPath, [
      "--conditions=react-server", "tests/helpers/read-identity-test-link.ts", email, kind,
    ], { env: { ...process.env, APP_ORIGIN: origin, PUBLIC_AUTH_SECRET: secret, TEST_DATABASE_URL: fixture.href } });
    return new URL(stdout).hash.slice(1);
  };
  async function createPublic(id: string, email: string, verified: boolean) {
    await owner.query(`INSERT INTO palonex_private.identity_user
      (id,name,email,"emailVerified","createdAt","updatedAt","consentVersion","consentedAt")
      VALUES ($1,'Email Fixture',$2,$3,now(),now(),'test',now())`, [id, email, verified]);
    await owner.query(`INSERT INTO palonex_private.identity_account
      (id,"accountId","providerId","userId",password,"createdAt","updatedAt")
      VALUES ($1,$2,'credential',$2,$3,now(),now())`, [randomUUID(), id, await hashPassword(password)]);
  }

  try {
    await createPublic(target, oldEmail, false);
    await createPublic(competing, competingEmail, true);
    await owner.query(`INSERT INTO palonex_private.admin_user (id,name,email,"emailVerified","createdAt","updatedAt")
      VALUES ($1,'Email Staff Fixture',$2,true,now(),now())`, [staff, staffEmail]);
    await owner.query(`INSERT INTO palonex_private.admin_account (id,"accountId","providerId","userId",password,"createdAt","updatedAt")
      VALUES ($1,$2,'credential',$2,$3,now(),now())`, [randomUUID(), staff, await hashPassword(password)]);
    await owner.query("INSERT INTO palonex_private.admin_staff (user_id,account_role) VALUES ($1,'manager')", [staff]);

    const staffCookie = cookieFrom(await login(staffEmail, true));
    const account = (action: string, reason?: string, cookie = staffCookie) =>
      send("admin/accounts", { action, id: target, ...(reason ? { reason } : {}) }, cookie);
    assert.equal((await account("email_status", undefined, "")).status, 401);
    assert.equal((await account("email_status")).status, 403);
    await owner.query("UPDATE palonex_private.admin_staff SET account_role='email' WHERE user_id=$1", [staff]);
    assert.equal((await account("resend_verification", "user_request")).status, 403);
    assert.equal((await send("admin/accounts", { action: "reauthenticate", password }, staffCookie)).status, 200);
    assert.equal((await account("verify_email")).status, 400);
    const resend = await account("resend_verification", "user_request");
    assert.equal(resend.status, 200);
    assert.deepEqual(await resend.json(), { queued: true });
    const verification = await readLink(oldEmail, "verify");
    await withoutInsert("identity_mail", async () => {
      assert.equal((await account("verify_email", "ownership_confirmed")).status, 503);
      assert.equal((await accountStatus()).emailVerified, false);
    });
    assert.equal((await account("verify_email", "ownership_confirmed")).status, 200);
    assert.equal((await post("verify", { link: verification })).status, 400);
    assert.equal((await account("resend_verification", "user_request")).status, 409);
    assert.equal((await account("send_password_reset", "user_request")).status, 200);
    const firstReset = await readLink(oldEmail, "reset");
    const reset = (link: string) => post("reset", { link, password, confirmation: password });
    await owner.query(`UPDATE palonex_private.identity_mail SET expires_at=clock_timestamp()-interval '1 second'
      WHERE user_id=$1 AND kind='reset' AND consumed_at IS NULL`, [target]);
    assert.equal((await reset(firstReset)).status, 400);
    await owner.query(`UPDATE palonex_private.identity_mail SET expires_at=clock_timestamp()+interval '1 minute'
      WHERE user_id=$1 AND kind='reset' AND consumed_at IS NULL`, [target]);
    const resetRequests = await Promise.all(Array.from({ length: 2 },
      () => account("send_password_reset", "user_request")));
    assert.deepEqual(resetRequests.map(response => response.status), [200, 200]);
    const { rowCount: usableJobs } = await owner.query(`SELECT 1 FROM palonex_private.identity_mail
      WHERE user_id=$1 AND kind='reset' AND consumed_at IS NULL AND payload IS NOT NULL`, [target]);
    assert.equal(usableJobs, 1);
    assert.equal((await reset(firstReset)).status, 400);
    const usableReset = await readLink(oldEmail, "reset");
    assert.equal((await reset(usableReset)).status, 200);
    assert.equal((await reset(usableReset)).status, 400);
    assert.equal((await post("forgot", { email: oldEmail })).status, 202);
    const staleReset = await readLink(oldEmail, "reset");

    const signedIn = cookieFrom(await login(oldEmail));
    const otherCookie = cookieFrom(await login(competingEmail));
    const requestChange = (email: string, cookie = signedIn) => post("email-change", { email, password }, cookie);
    const finish = (link: string, cookie = signedIn) => post("confirm-email-change", { link }, cookie);
    const confirmation = await Promise.all([requestChange(superseded), requestChange(proposed.toUpperCase())]);
    assert.deepEqual(confirmation.map(response => response.status), [202, 202]);
    assert.deepEqual(await accountStatus(), { email: oldEmail, emailVerified: true, email_version: 0 });
    assert.equal((await (await account("email_status")).json()).pending, true);
    const racedLink = await readLink(oldEmail, "change");
    // Make the final intended address deterministic after the concurrent requests.
    assert.equal((await requestChange(proposed)).status, 202);
    const link = await readLink(oldEmail, "change");
    assert.equal((await finish(racedLink)).status, 400);
    assert.equal((await finish(link, otherCookie)).status, 400);
    await owner.query(`UPDATE palonex_private.identity_mail SET expires_at=clock_timestamp()-interval '1 second'
      WHERE user_id=$1 AND kind='change' AND consumed_at IS NULL`, [target]);
    assert.equal((await finish(link)).status, 400);
    await owner.query(`UPDATE palonex_private.identity_mail SET expires_at=clock_timestamp()+interval '5 minutes'
      WHERE user_id=$1 AND kind='change' AND consumed_at IS NULL`, [target]);
    await owner.query("UPDATE palonex_private.identity_user SET email_version=1 WHERE id=$1", [target]);
    assert.equal((await finish(link)).status, 400);
    await owner.query("UPDATE palonex_private.identity_user SET email_version=0 WHERE id=$1", [target]);

    // A unique index arbitrates the final email across accounts, including signups.
    assert.equal((await requestChange(proposed, otherCookie)).status, 202);
    const competitorLink = await readLink(competingEmail, "change");
    await withoutInsert("identity_mail", async () => {
      assert.equal((await finish(link)).status, 503);
      assert.deepEqual(await accountStatus(), { email: oldEmail, emailVerified: true, email_version: 0 });
    });
    const gate = new pg.Client({ connectionString: fixture.href });
    await gate.connect();
    await gate.query("BEGIN");
    let completing: Promise<Response> | undefined;
    let resetting: Promise<Response> | undefined;
    try {
      await gate.query("SELECT 1 FROM palonex_private.identity_user WHERE id=$1 FOR UPDATE", [target]);
      completing = finish(link);
      let waitingForAccount = false;
      for (let attempt = 0; attempt < 200; attempt++) {
        const waiting = await owner.query(`SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
          AND usename='palonex_runtime' AND wait_event_type='Lock'
          AND strpos(query,'SELECT id,email,email_version,reset_generation,status')>0`);
        if (waiting.rowCount) { waitingForAccount = true; break; }
        await delay(15);
      }
      assert.equal(waitingForAccount, true);
      resetting = reset(staleReset);
    } finally {
      await gate.query("ROLLBACK");
      await gate.end();
      await Promise.allSettled([completing, resetting]);
    }
    const concurrent = await Promise.all([
      completing, account("send_password_reset", "user_request"), account("resend_verification", "user_request"), resetting,
    ]);
    assert.deepEqual(concurrent.map(response => response?.status), [200, 200, 409, 400]);
    assert.equal((await finish(link)).status, 401);
    assert.equal((await finish(competitorLink, otherCookie)).status, 409);
    assert.equal((await login(oldEmail)).status, 401);
    const newCookie = cookieFrom(await login(proposed));
    assert.equal((await finish(link, newCookie)).status, 400);
    const registering = registration();
    assert.equal((await requestChange(registering.email, newCookie)).status, 202);
    const contestedLink = await readLink(proposed, "change");
    assert.equal((await post("register", registering)).status, 202);
    assert.equal((await finish(contestedLink, newCookie)).status, 409);
    await owner.query("DELETE FROM palonex_private.identity_user WHERE email=$1", [registering.email]);
    assert.equal((await post("reset", { link: staleReset, password, confirmation: password })).status, 400);
    assert.deepEqual(await accountStatus(), { email: proposed, emailVerified: true, email_version: 1 });
    const audit = await account("email_audit");
    assert.equal(audit.status, 200);
    const serialized = await audit.text();
    assert.ok(serialized.includes("email_change_completed"));
    for (const value of [password, verification, staleReset, firstReset, usableReset, link, competitorLink, racedLink, contestedLink, signedIn, staffCookie, proposed, oldEmail]) {
      assert.ok(!serialized.includes(value) && !output.includes(value), "Private fixture values must stay out of logs and audit.");
    }
    const nextCompetitorEmail = `${randomUUID()}@example.test`;
    assert.equal((await requestChange(nextCompetitorEmail, otherCookie)).status, 202);
    const pendingDuringSuspension = await readLink(competingEmail, "change");
    await owner.query("UPDATE palonex_private.admin_staff SET account_role='lifecycle' WHERE user_id=$1", [staff]);
    const [completion, suspended] = await Promise.all([
      finish(pendingDuringSuspension, otherCookie),
      send("admin/accounts", { action: "suspend", id: competing, version: 0, reason: "policy_requirement" }, staffCookie),
    ]);
    assert.equal(suspended.status, 200);
    const { rows: [afterSuspension] } = await owner.query("SELECT email,status FROM palonex_private.identity_user WHERE id=$1", [competing]);
    assert.ok(completion.status === 200 || completion.status === 401);
    assert.deepEqual(afterSuspension, { email: completion.status === 200 ? nextCompetitorEmail : competingEmail, status: "suspended" });
    await owner.query("UPDATE palonex_private.admin_staff SET enabled=false WHERE user_id=$1", [staff]);
    assert.equal((await account("email_status")).status, 401);
  } finally {
    await owner.query("DELETE FROM palonex_private.identity_user WHERE id=ANY($1::text[])", [[target, competing]]);
    await owner.query("DELETE FROM palonex_private.admin_user WHERE id=$1", [staff]);
  }
});

test("lifecycle transitions enforce permissions, invalidate credentials, recover safely and preserve dependencies", async () => {
  const id = randomUUID(), staff = randomUUID(), password = randomUUID();
  const email = `${id}@example.test`, staffEmail = `${staff}@example.test`;
  const unverified = registration();
  const send = (path: string, data: object, cookie?: string) => fetch(origin + "/api/" + path, {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(data), signal: AbortSignal.timeout(10_000),
  });
  const getCookie = (response: Response) => {
    assert.equal(response.status, 200);
    const cookie = response.headers.getSetCookie().find(value => value.includes("session_token="));
    assert.ok(cookie);
    return cookie.split(";")[0];
  };
  const login = () => post("login", { email, password });
  const current = async () => (await owner.query(`SELECT status,lifecycle_version,"emailVerified",reset_required
    FROM palonex_private.identity_user WHERE id=$1`, [id])).rows[0];
  const link = async (kind: "reset" | "lifecycle_recovery" | "verify", recipient = email) => {
    const { stdout } = await promisify(execFile)(process.execPath, [
      "--conditions=react-server", "tests/helpers/read-identity-test-link.ts", recipient, kind,
    ], { env: { ...process.env, APP_ORIGIN: origin, PUBLIC_AUTH_SECRET: secret, TEST_DATABASE_URL: fixture.href } });
    return new URL(stdout).hash.slice(1);
  };
  try {
    const hash = await hashPassword(password);
    await owner.query(`INSERT INTO palonex_private.identity_user
      (id,name,email,"emailVerified","createdAt","updatedAt","consentVersion","consentedAt")
      VALUES ($1,'Lifecycle User Fixture',$2,true,now(),now(),'test',now())`, [id, email]);
    await owner.query(`INSERT INTO palonex_private.identity_account
      (id,"accountId","providerId","userId",password,"createdAt","updatedAt")
      VALUES ($1,$2,'credential',$2,$3,now(),now())`, [randomUUID(), id, hash]);
    await owner.query(`INSERT INTO palonex_private.admin_user (id,name,email,"emailVerified","createdAt","updatedAt")
      VALUES ($1,'Lifecycle Staff Fixture',$2,true,now(),now())`, [staff, staffEmail]);
    await owner.query(`INSERT INTO palonex_private.admin_account
      (id,"accountId","providerId","userId",password,"createdAt","updatedAt")
      VALUES ($1,$2,'credential',$2,$3,now(),now())`, [randomUUID(), staff, hash]);
    await owner.query("INSERT INTO palonex_private.admin_staff (user_id,account_role) VALUES ($1,'manager')", [staff]);
    await owner.query("INSERT INTO palonex_private.intern_profile (candidate_id,education,institution,skills) VALUES ($1,'Fixture','Fixture','Fixture')", [id]);
    await owner.query("INSERT INTO palonex_private.connect_request (id,owner_id,payload) VALUES ($1,$2,'{}')", [randomUUID(), id]);
    await owner.query(`INSERT INTO palonex_private.private_document (id,object_key,owner_id,module,resource_id,size_bytes,sha256)
      VALUES ($1,$2,$3,'internhub',$4,1,repeat('0',64))`, [randomUUID(), randomUUID(), id, randomUUID()]);
    const staffCookie = getCookie(await send("admin/session", { email: staffEmail, password }));
    const admin = (action: string, version?: number, cookie = staffCookie) => send("admin/accounts",
      { action, id, ...(version === undefined ? {} : { version, reason: "policy_requirement" }) }, cookie);
    const holderCookie = getCookie(await login());
    assert.equal((await admin("suspend", 0, "")).status, 401);
    assert.equal((await admin("suspend", 0, holderCookie)).status, 401);
    assert.equal((await admin("suspend", 0)).status, 403);
    await owner.query("UPDATE palonex_private.admin_staff SET account_role='lifecycle' WHERE user_id=$1", [staff]);
    assert.equal((await admin("suspend", 0)).status, 403);
    assert.equal((await send("admin/accounts", { action: "reauthenticate", password }, staffCookie)).status, 200);
    assert.equal((await post("forgot", { email })).status, 202);
    const staleReset = await link("reset");
    await withoutInsert("identity_mail", async () => {
      assert.equal((await admin("suspend", 0)).status, 503);
      assert.equal((await current()).status, "active");
    });
    const [first, second, racingLogin, racingReset] = await Promise.all([
      admin("suspend", 0), admin("suspend", 0), login(),
      post("reset", { link: staleReset, password, confirmation: password }),
    ]);
    assert.deepEqual([first.status, second.status].sort(), [200, 409]);
    assert.ok([200, 401].includes(racingLogin.status));
    assert.ok([200, 400].includes(racingReset.status));
    assert.equal((await owner.query('SELECT 1 FROM palonex_private.identity_session WHERE "userId"=$1', [id])).rowCount, 0);
    assert.equal((await login()).status, 401);
    assert.equal((await post("profile", { name: "Rejected fixture" }, holderCookie)).status, 401);
    assert.equal((await post("reset", { link: staleReset, password, confirmation: password })).status, 400);
    assert.equal((await admin("recover", 1)).status, 200);

    const challenge = await link("lifecycle_recovery");
    const recover = (provided: string, token = challenge) => post("recover-account", { link: token, password: provided });
    assert.equal((await recover(randomUUID())).status, 400);
    await owner.query(`UPDATE palonex_private.identity_mail SET expires_at=now()-interval '1 second'
      WHERE kind='lifecycle_recovery' AND user_id=$1 AND consumed_at IS NULL`, [id]);
    assert.equal((await recover(password)).status, 400);
    await owner.query(`UPDATE palonex_private.identity_mail SET expires_at=now()+interval '1 minute'
      WHERE kind='lifecycle_recovery' AND user_id=$1 AND consumed_at IS NULL`, [id]);
    await owner.query("UPDATE palonex_private.admin_staff SET enabled=false WHERE user_id=$1", [staff]);
    assert.equal((await recover(password)).status, 400);
    await owner.query("UPDATE palonex_private.admin_staff SET enabled=true WHERE user_id=$1", [staff]);
    assert.equal((await recover(password)).status, 400);
    assert.equal((await admin("recover", 1)).status, 200);
    const fresh = await link("lifecycle_recovery");
    await owner.query("UPDATE palonex_private.admin_staff SET account_role='manager' WHERE user_id=$1", [staff]);
    assert.equal((await recover(password, fresh)).status, 400);
    await owner.query("UPDATE palonex_private.admin_staff SET account_role='lifecycle' WHERE user_id=$1", [staff]);
    assert.equal((await recover(password, fresh)).status, 400);
    await owner.query("UPDATE palonex_private.identity_user SET reset_required=true,reset_generation=reset_generation+1 WHERE id=$1", [id]);
    assert.equal((await recover(password, fresh)).status, 400);
    assert.equal((await admin("recover", 1)).status, 200);
    const finalLink = await link("lifecycle_recovery");
    const [recoveryOne, recoveryTwo, staleSuspension] = await Promise.all([
      recover(password, finalLink), recover(password, finalLink), admin("suspend", 1),
    ]);
    assert.deepEqual([recoveryOne.status, recoveryTwo.status].sort(), [200, 400]);
    assert.equal(staleSuspension.status, 409);
    assert.equal((await login()).status, 401);
    assert.deepEqual(await current(), { status: "active", lifecycle_version: 2, emailVerified: true, reset_required: true });

    assert.equal((await admin("suspend", 2)).status, 200);
    const competing = await Promise.all([admin("reactivate", 3), admin("soft_delete", 3)]);
    assert.deepEqual(competing.map(item => item.status).sort(), [200, 409]);
    if ((await current()).status === "active") assert.equal((await admin("soft_delete", 4)).status, 200);
    assert.equal((await current()).status, "soft_deleted");
    assert.equal((await login()).status, 401);
    const retention = await admin("retention_status");
    assert.equal(retention.status, 200);
    assert.deepEqual(await retention.json(), {
      softDeleted: true, internHub: true, connect: true, notifications: false,
      purgeEligible: false, policyApproved: false, operatorDocumentReviewRequired: true,
    });
    const listed = await send("admin/accounts", { action: "list", search: id, page: 1 }, staffCookie);
    assert.equal((await listed.json()).items[0].email, "");
    assert.equal((await owner.query("SELECT 1 FROM palonex_private.private_document WHERE owner_id=$1", [id])).rowCount, 1);
    const restricted = new pg.Client({ connectionString: runtime.href });
    await restricted.connect();
    try {
      await assert.rejects(restricted.query("DELETE FROM palonex_private.identity_user WHERE id=$1", [id]), { code: "42501" });
      await assert.rejects(restricted.query("SELECT 1 FROM palonex_private.private_document WHERE owner_id=$1", [id]), { code: "42501" });
    } finally { await restricted.end(); }
    const status = await admin("lifecycle_status");
    assert.equal(status.status, 200);
    const audit = await status.text();
    for (const value of [password, challenge, finalLink, email, staffCookie, holderCookie]) {
      assert.ok(!audit.includes(value) && !output.includes(value), "Lifecycle output must redact fixture secrets.");
    }
    assert.ok(audit.includes("soft_delete"));
    const duplicate = { ...registration(), email };
    assert.equal((await post("register", duplicate)).status, 202);
    assert.equal((await owner.query("SELECT 1 FROM palonex_private.identity_user WHERE email=$1", [email])).rowCount, 1);
    assert.equal((await post("register", unverified)).status, 202);
    const { rows: [unverifiedUser] } = await owner.query<{ id: string }>(
      "SELECT id FROM palonex_private.identity_user WHERE email=$1", [unverified.email]);
    const verificationLink = await link("verify", unverified.email);
    const updateUnverified = (action: string, version: number) => send("admin/accounts",
      { action, id: unverifiedUser.id, version, reason: "policy_requirement" }, staffCookie);
    const [suspended, verification] = await Promise.all([
      updateUnverified("suspend", 0), post("verify", { link: verificationLink }),
    ]);
    assert.equal(suspended.status, 200);
    assert.ok([200, 400].includes(verification.status));
    assert.equal((await post("verify", { link: verificationLink })).status, 400);
    assert.equal((await updateUnverified("reactivate", 1)).status, 200);
    const { rows: [reactivated] } = await owner.query(
      'SELECT status,"emailVerified" FROM palonex_private.identity_user WHERE id=$1', [unverifiedUser.id]);
    assert.deepEqual(reactivated, { status: "active", emailVerified: verification.status === 200 });

    assert.equal((await post("forgot", { email: unverified.email })).status, 202);
    const precedingReset = await link("reset", unverified.email);
    const [firstDelete, secondDelete, racingResetCompletion, racingIssuance] = await Promise.all([
      updateUnverified("soft_delete", 2), updateUnverified("soft_delete", 2),
      post("reset", { link: precedingReset, password, confirmation: password }),
      post("forgot", { email: unverified.email }),
    ]);
    assert.deepEqual([firstDelete.status, secondDelete.status].sort(), [200, 409]);
    assert.equal((await updateUnverified("reactivate", 3)).status, 409);
    assert.ok([200, 400].includes(racingResetCompletion.status));
    assert.equal(racingIssuance.status, 202);
    const { rowCount: liveResetJobs } = await owner.query(`SELECT 1 FROM palonex_private.identity_mail
      WHERE user_id=$1 AND kind='reset' AND consumed_at IS NULL AND payload IS NOT NULL`, [unverifiedUser.id]);
    assert.equal(liveResetJobs, 0);
    assert.equal((await post("reset", { link: precedingReset, password, confirmation: password })).status, 400);

    await owner.query(`UPDATE palonex_private.admin_session SET "expiresAt"=now()-interval '1 second' WHERE "userId"=$1`, [staff]);
    assert.equal((await admin("lifecycle_status")).status, 401);
    await owner.query(`UPDATE palonex_private.admin_session SET "expiresAt"=now()+interval '1 minute' WHERE "userId"=$1`, [staff]);
    await owner.query("UPDATE palonex_private.admin_staff SET enabled=false WHERE user_id=$1", [staff]);
    assert.equal((await admin("lifecycle_status")).status, 401);
  } finally {
    await owner.query("DELETE FROM palonex_private.identity_user WHERE email=$1", [unverified.email]);
    await owner.query("DELETE FROM palonex_private.private_document WHERE owner_id=$1", [id]);
    await owner.query("DELETE FROM palonex_private.identity_user WHERE id=$1", [id]);
    await owner.query("DELETE FROM palonex_private.admin_user WHERE id=$1", [staff]);
  }
});

test("the built identity boundary rejects unsafe requests and audits committed changes", async () => {
  const fixtureAccount = registration();
  const postRaw = (path: string, body: string, headers: Record<string, string>) => fetch(origin + path, {
    method: "POST", headers, body, signal: AbortSignal.timeout(10_000),
  });
  const same = { Origin: origin, "Content-Type": "application/json" };
  const rawEndpoint = "/api/identity/register";
  assert.equal((await postRaw(rawEndpoint, "{}", { "Content-Type": "application/json" })).status, 403);
  assert.equal((await postRaw(rawEndpoint, "{}", { ...same, "Sec-Fetch-Site": "cross-site" })).status, 403);
  assert.equal((await postRaw(rawEndpoint, "{", same)).status, 400);
  assert.equal((await postRaw(rawEndpoint, "x".repeat(7000), same)).status, 413);
  assert.equal((await postRaw(rawEndpoint, "{}", { ...same, "Content-Type": "text/plain" })).status, 415);
  assert.equal((await post("register", { ...fixtureAccount, actor: randomUUID() })).status, 400);
  const noCredential = await fetch(origin + "/api/health/database");
  assert.equal(noCredential.status, 401);
  assert.deepEqual(await (await fetch(origin + "/api/health/live")).json(), { status: "ok" });
  const ready = await fetch(origin + "/api/health/database", { headers: { Authorization: `Bearer ${cronSecret}` } });
  assert.equal(ready.status, 200);
  assert.deepEqual(await ready.json(), { status: "ok" });

  try {
    assert.equal((await post("register", fixtureAccount)).status, 202);
    const { stdout } = await promisify(execFile)(process.execPath, [
      "--conditions=react-server", "tests/helpers/read-identity-test-link.ts", fixtureAccount.email, "verify",
    ], { env: { ...process.env, APP_ORIGIN: origin, PUBLIC_AUTH_SECRET: secret, TEST_DATABASE_URL: fixture.href } });
    const link = new URL(stdout).hash.slice(1);
    await withoutInsert("account_security_audit", async () => {
      assert.equal((await post("verify", { link })).status, 503);
    });
    assert.equal((await post("verify", { link })).status, 200);
    assert.equal((await post("verify", { link })).status, 400);
    const fixed = randomUUID();
    const login = () => post("login", { email: fixtureAccount.email, password: fixtureAccount.password },
      `palonex-public.session_token=${fixed}`);
    await withoutInsert("account_security_audit", async () => {
      const denied = await login();
      assert.equal(denied.status, 503);
      assert.equal(denied.headers.getSetCookie().length, 0);
      const rows = await owner.query(`SELECT 1 FROM palonex_private.identity_session s
        JOIN palonex_private.identity_user u ON u.id=s."userId" WHERE u.email=$1`, [fixtureAccount.email]);
      assert.equal(rows.rowCount, 0);
    });
    const signedIn = await login();
    assert.equal(signedIn.status, 200);
    const cookie = signedIn.headers.getSetCookie().find(value => value.includes("session_token="));
    assert.ok(cookie && !cookie.includes(fixed));
    const session = cookie.split(";")[0];
    const profile = { name: "<strong>Unicode Ω</strong>" };
    await withoutInsert("account_security_audit", async () => {
      assert.equal((await post("profile", profile, session)).status, 503);
      const { rows: [user] } = await owner.query("SELECT name FROM palonex_private.identity_user WHERE email=$1", [fixtureAccount.email]);
      assert.equal(user.name, fixtureAccount.name);
    });
    assert.equal((await post("profile", profile, session)).status, 200);
    const rendered = await fetch(origin + "/account", { headers: { Cookie: session } });
    assert.equal(rendered.status, 200);
    assert.ok(!(await rendered.text()).includes(profile.name));
    const { rows } = await owner.query(`SELECT a.action FROM palonex_private.account_security_audit a
      JOIN palonex_private.identity_user u ON a.target_id::text=u.id WHERE u.email=$1 ORDER BY a.created_at`, [fixtureAccount.email]);
    assert.deepEqual(rows.map(row => row.action), ["self_email_verified", "public_sign_in", "profile_updated"]);
    assert.ok(!output.includes(link) && !output.includes(fixtureAccount.password) && !output.includes(session));
  } finally {
    await owner.query("DELETE FROM palonex_private.identity_user WHERE email=$1", [fixtureAccount.email]);
  }
});

test("the built app sends committed verification and reset jobs and retries failures via the authorized GET", async () => {
  assert.ok(!output.includes("fixture.resend_attempt"), "The paused app must not attempt delivery.");
  await stopServer();
  await startServer(true);

  const input = registration();
  const retry = { ...registration(), email: `${randomUUID()}@retry.example.test` };
  const expired = { ...registration(), email: `${randomUUID()}@retry.example.test` };
  async function settledJob(email: string, kind: "verify" | "reset") {
    for (let attempt = 0; attempt < 200; attempt++) {
      const { rows: [job] } = await owner.query<{
        id: string; attempts: number; sent: boolean; deferred: boolean; encrypted: boolean;
      }>(`SELECT m.id, m.attempts, m.sent_at IS NOT NULL AS sent,
                 m.lease IS NULL AND m.available_at > now() AS deferred,
                 m.payload IS NOT NULL AS encrypted
          FROM palonex_private.identity_mail m JOIN palonex_private.identity_user u ON u.id=m.user_id
          WHERE u.email=$1 AND m.kind=$2 AND m.consumed_at IS NULL`, [email, kind]);
      if (job && (job.sent || job.deferred)) return job;
      await delay(25);
    }
    throw new Error("The identity mail attempt did not finish.");
  }
  const batch = (secret: string) => fetch(origin + "/api/internal/identity-mail", {
    headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(10_000),
  });
  const sentCount = (id: string) => output.split(`"key":"identity-${id}"`).length - 1;
  try {
    assert.equal((await post("register", input)).status, 202);
    const verify = await settledJob(input.email, "verify");
    assert.deepEqual([verify.sent, verify.attempts, verify.encrypted, sentCount(verify.id)], [true, 1, true, 1]);

    const { stdout } = await promisify(execFile)(process.execPath, [
      "--conditions=react-server", "tests/helpers/read-identity-test-link.ts", input.email, "verify",
    ], { env: { ...process.env, APP_ORIGIN: origin, PUBLIC_AUTH_SECRET: secret, TEST_DATABASE_URL: fixture.href,
      VERCEL: "", VERCEL_ENV: "" } });
    assert.equal((await post("verify", { link: new URL(stdout).hash.slice(1) })).status, 200);
    assert.equal((await post("forgot", { email: input.email })).status, 202);
    const reset = await settledJob(input.email, "reset");
    assert.deepEqual([reset.sent, reset.attempts, reset.encrypted, sentCount(reset.id)], [true, 1, true, 1]);

    assert.equal((await post("register", retry)).status, 202);
    const failed = await settledJob(retry.email, "verify");
    assert.deepEqual([failed.sent, failed.attempts, failed.deferred, failed.encrypted], [false, 1, true, true]);
    assert.equal((await batch("invalid")).status, 401);
    assert.deepEqual(await (await batch(cronSecret)).json(), { sent: 0, failed: 0 });
    assert.equal((await post("register", expired)).status, 202);
    const expiredJob = await settledJob(expired.email, "verify");
    assert.equal(expiredJob.sent, false);
    await owner.query("UPDATE palonex_private.identity_mail SET available_at=now(), expires_at=now() WHERE id=$1", [expiredJob.id]);
    await owner.query("UPDATE palonex_private.identity_mail SET available_at=now() WHERE id=$1", [failed.id]);

    const results = await Promise.all([batch(cronSecret), batch(cronSecret)]);
    const summaries = await Promise.all(results.map(response => response.json()));
    assert.equal(summaries.reduce((total, { sent }) => total + sent, 0), 1);
    assert.ok(summaries.every(({ failed }) => failed === 0));
    assert.deepEqual(await (await batch(cronSecret)).json(), { sent: 0, failed: 0 });
    assert.deepEqual([sentCount(verify.id), sentCount(reset.id), sentCount(failed.id), sentCount(expiredJob.id)], [1, 1, 2, 1]);
  } finally {
    await owner.query("DELETE FROM palonex_private.identity_user WHERE email=ANY($1::text[])", [[input.email, retry.email, expired.email]]);
  }
});
