import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import { betterAuth } from "better-auth";
import type { PoolClient } from "pg";
import { PostgresDialect, type PostgresDialectConfig, type PostgresPoolClient } from "kysely";
import { hasVerifiedAccess, type PublicRole } from "../../features/identity/schema.ts";
import { getDatabase, transaction } from "./database.ts";
import { identityConfig, identityKey } from "./identity-config.ts";
import { enqueueIdentityEmail, type AuthMailKind } from "./identity-mail.ts";
import { trustedClientIp } from "./deployment.ts";
import { captureRegistrationAuthError } from "./registration-diagnostics.ts";
import { HttpError } from "./http.ts";

type MailIdentity = { id: string; email: string; emailVersion?: number; resetGeneration?: string };
type QueueAuthMail = (kind: AuthMailKind, user: MailIdentity, token: string) => Promise<void>;

const queueIdentityMail: QueueAuthMail = async (kind, user, token) => {
  if (typeof user.emailVersion !== "number" || typeof user.resetGeneration !== "string") {
    throw new Error("Email binding unavailable.");
  }
  await enqueueIdentityEmail(kind, user.id, token, { email: user.email, version: user.emailVersion, generation: user.resetGeneration });
};

function buildIdentityAuth({ secret, origin, secure } = identityConfig(), pool: PostgresDialectConfig["pool"] = getDatabase(), ownsTransactions = true, queueMail: QueueAuthMail = queueIdentityMail) {
  return betterAuth({
    appName: "PaLoNex Accounts", baseURL: origin, trustedOrigins: [origin], secret, basePath: "/api/identity/engine",
    database: { dialect: new PostgresDialect({ pool }), type: "postgres", schemaName: "palonex_private", transaction: ownsTransactions },
    user: { modelName: "identity_user", additionalFields: {
      consentVersion: { type: "string", required: true },
      consentedAt: { type: "date", required: true },
      emailVersion: { type: "number", required: false, input: false, returned: false, fieldName: "email_version" },
      resetGeneration: { type: "string", required: false, input: false, returned: false, fieldName: "reset_generation" },
      status: { type: "string", required: false, input: false, defaultValue: "active" },
    } },
    account: { modelName: "identity_account" },
    session: { modelName: "identity_session", expiresIn: 7 * 86400, disableSessionRefresh: true, cookieCache: { enabled: false } },
    verification: { modelName: "identity_verification", storeIdentifier: "hashed" },
    emailAndPassword: {
      enabled: true, autoSignIn: false, requireEmailVerification: true, minPasswordLength: 14, maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true, resetPasswordTokenExpiresIn: 1800,
      sendResetPassword: ({ user, token }) => queueMail("reset", user, token),
    },
    emailVerification: {
      sendOnSignUp: false, sendOnSignIn: false, autoSignInAfterVerification: false, expiresIn: 3600,
      sendVerificationEmail: ({ user, token }) => queueMail("verify", user, token),
    },
    advanced: {
      database: { generateId: () => randomUUID() },
      cookiePrefix: "palonex-public", useSecureCookies: secure,
      defaultCookieAttributes: { sameSite: "lax", httpOnly: true, secure },
      ipAddress: { disableIpTracking: true },
    },
    rateLimit: { enabled: false },
    logger: { level: "error", log: (_level, _message, ...args) => captureRegistrationAuthError(...args) },
  });
}

let auth: ReturnType<typeof buildIdentityAuth> | undefined;
export function identityAuth(config?: ReturnType<typeof identityConfig>, pool?: ReturnType<typeof getDatabase>) {
  return auth ??= buildIdentityAuth(config, pool);
}

// The outer application transaction owns both the connection and the commit.
export function identityAuthInTransaction(client: PoolClient, queueMail?: QueueAuthMail) {
  const borrowed = { query: client.query.bind(client), release() {} } as PostgresPoolClient;
  return buildIdentityAuth(undefined, {
    options: {},
    connect: async () => borrowed,
    end: async () => {},
  }, false, queueMail);
}

export function hasPublicCookie(headers: Headers) {
  return (headers.get("cookie") ?? "").split(";")
    .some(part => /^(?:__Secure-)?palonex-public\.session_token=/.test(part.trim()));
}

export async function currentIdentity(headers: Headers) {
  if (!hasPublicCookie(headers)) return null;
  const data = await identityAuth().api.getSession({ headers });
  if (!data || !hasVerifiedAccess({ status: data.user.status ?? "", emailVerified: data.user.emailVerified })) return null;
  const { rowCount } = await getDatabase().query(
    `SELECT 1 FROM palonex_private.identity_user u JOIN palonex_private.identity_session s
       ON s."userId"=u.id WHERE u.id=$1 AND s.id=$2 AND s."expiresAt">clock_timestamp()
       AND u.status='active' AND u."emailVerified" AND NOT u.reset_required`, [data.user.id, data.session.id]);
  if (!rowCount) return null;
  return {
    id: data.user.id, name: data.user.name, email: data.user.email, emailVerified: data.user.emailVerified,
    createdAt: data.user.createdAt, sessionId: data.session.id,
  };
}

export async function requireIdentity(headers: Headers, role: PublicRole = "registered") {
  const user = await currentIdentity(headers);
  if (!user) throw new HttpError(401, "Sign in to your verified PaLoNex account.");
  if (role !== "registered") {
    const { rowCount } = await getDatabase().query(
      "SELECT 1 FROM palonex_private.identity_role WHERE user_id=$1 AND role=$2", [user.id, role]);
    if (!rowCount) throw new HttpError(403, "Your account does not have this permission.");
  }
  return user;
}

const limits = { register: 3, login: 10, resend: 3, forgot: 3, verify: 8, reset: 8, password: 6, profile: 20, email_change: 4, email_confirm: 8, lifecycle_write: 12, account_lookup: 60, activity_read: 80, activity_detail: 80, activity_operations: 40, lifecycle_recovery: 6, admin_reset_email: 4, admin_verify_email: 4, admin_resend_email: 4, intern_profile: 20, intern_apply: 5, connect_write: 20, connect_submit: 5, notification_settings: 30 } as const;

export async function limitIdentity(request: Request, operation: keyof typeof limits, subject: string) {
  const value = trustedClientIp(request);
  const keys = [[`subject:${subject}`, limits[operation]], [value ? `network:${value}` : "shared", value ? 30 : 90], ["global", 240]] as const;
  const secret = identityKey("rate");
  await transaction(async client => {
    for (const [key, maximum] of keys) {
      const digest = createHmac("sha256", secret).update(operation).update("\0").update(key).digest("base64url");
      const { rows } = await client.query<{ hits: number }>(`
        INSERT INTO palonex_private.identity_rate (key,window_start,hits)
        VALUES ($1,date_bin('15 minutes',now(),'2000-01-01 00:00:00+00'),1)
        ON CONFLICT (key,window_start) DO UPDATE SET hits=identity_rate.hits+1 RETURNING hits`, [digest]);
      if (rows[0].hits > maximum) throw new HttpError(429, "Too many attempts. Try again in 15 minutes.", 900);
    }
  });
}
