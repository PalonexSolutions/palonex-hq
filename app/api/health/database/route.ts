import { getDatabase } from "@/lib/server/database";
import { requireOperatorBearer } from "@/lib/server/worker";
import { apiRequest } from "@/lib/server/http";

export const dynamic = "force-dynamic";

const required = [
  "enquiries", "enquiry_notifications", "enquiry_rate_limits", "enquiry_notes", "enquiry_audit",
  "admin_user", "admin_account", "admin_session", "admin_staff", "admin_login_limits",
  "identity_user", "identity_account", "identity_session", "identity_verification",
  "identity_rate", "identity_role", "identity_mail", "identity_audit",
  "insight_public", "insight_article", "insight_audit",
  "enquiry_followup", "product_public", "product", "product_audit",
  "intern_open_opportunity", "intern_application", "intern_interview", "intern_audit",
  "connect_public_opportunity", "connect_request", "connect_note", "connect_update", "connect_meeting", "connect_audit",
  "platform_notification", "notification_preference", "account_security_audit",
].map(table => `palonex_private.${table}`);

export async function GET(request: Request) {
  const response = apiRequest("database.health_failed");
  try {
    requireOperatorBearer(request);
    const { rows: [result] } = await getDatabase().query<{ ready: boolean }>(`
      SELECT bool_and(coalesce(has_table_privilege(relation, 'SELECT'), false))
        AND EXISTS (
          SELECT 1 FROM pg_attribute
          WHERE attrelid=to_regclass('palonex_private.admin_staff')
            AND attname='recovery_authorization_version' AND NOT attisdropped
        ) AND (
          SELECT count(*)=13 FROM pg_attribute
          WHERE NOT attisdropped AND (
            (attrelid=to_regclass('palonex_private.identity_user') AND attname IN ('reset_required','reset_generation','email_version','lifecycle_version','deleted_at','deleted_by'))
            OR (attrelid=to_regclass('palonex_private.identity_mail') AND attname IN ('reset_generation','email_version','request_id','terminal_at','lifecycle_version','terminal_outcome'))
            OR (attrelid=to_regclass('palonex_private.admin_session') AND attname='reauthenticated_at')
          )
        ) AND EXISTS (
          SELECT 1 FROM pg_index WHERE indexrelid=to_regclass('palonex_private.identity_verification_owner_idx') AND indisvalid
        ) AS ready
      FROM (SELECT to_regclass(name) AS relation FROM unnest($1::text[]) AS name) AS required`, [required]);
    if (!result.ready) throw new Error("The runtime schema is incomplete or inaccessible.");
    return response.json({ status: "ok" });
  } catch (error) { return response.error(error); }
}
