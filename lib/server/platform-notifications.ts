import "server-only";
import type { PoolClient } from "pg";
import { getDatabase } from "./database.ts";
import { HttpError } from "./http.ts";

export const notificationModules = ["internhub","connect"] as const;
export type NotificationModule = typeof notificationModules[number];
type Kind = "activity"|"interview"|"meeting"|"information";

export async function notifyPublicAccount(client: PoolClient, event: {
  owner: string; module: NotificationModule; resource: string; source: string; kind: Kind;
}) {
  await client.query(`INSERT INTO palonex_private.platform_notification (owner_id,module,resource_id,source_id,kind)
    SELECT $1,$2,$3,$4,$5 WHERE COALESCE((
      SELECT enabled FROM palonex_private.notification_preference WHERE owner_id=$1 AND module=$2
    ),true)
    ON CONFLICT (module,source_id) DO NOTHING`,[event.owner,event.module,event.resource,event.source,event.kind]);
}

export async function notificationInbox(owner: string) {
  const db = getDatabase();
  const [items, preferences] = await Promise.all([
    db.query<{id:string;module:NotificationModule;kind:Kind;resource_id:string;created_at:Date;read_at:Date|null}>(`
      SELECT id,module,kind,resource_id,created_at,read_at FROM palonex_private.platform_notification
      WHERE owner_id=$1 ORDER BY created_at DESC,id DESC LIMIT 50`,[owner]),
    db.query<{module:NotificationModule;enabled:boolean}>(`
      SELECT module,enabled FROM palonex_private.notification_preference WHERE owner_id=$1`,[owner]),
  ]);
  return {items:items.rows,preferences:Object.fromEntries(preferences.rows.map(row=>[row.module,row.enabled]))};
}
export async function markNotificationRead(owner: string,id: string) {
  const result = await getDatabase().query(`UPDATE palonex_private.platform_notification SET read_at=COALESCE(read_at,now())
    WHERE id=$1 AND owner_id=$2`,[id,owner]);
  if (!result.rowCount) throw new HttpError(404,"Notification not found.");
}
export async function setNotificationPreference(owner: string,module: NotificationModule,enabled: boolean) {
  await getDatabase().query(`INSERT INTO palonex_private.notification_preference(owner_id,module,enabled)
    VALUES ($1,$2,$3) ON CONFLICT(owner_id,module) DO UPDATE SET enabled=excluded.enabled`,[owner,module,enabled]);
}
