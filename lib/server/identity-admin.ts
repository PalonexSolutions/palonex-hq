import "server-only";
import { getDatabase } from "./database.ts";
import type { LifecycleState } from "../../features/admin/account-lifecycle.ts";

export async function identityCounts(includeDeleted = false) {
  const { rows } = await getDatabase().query<{ total: number; verified: number; suspended: number; softDeleted: number }>(`
    SELECT count(*)::int AS total, count(*) FILTER (WHERE "emailVerified")::int AS verified,
      count(*) FILTER (WHERE status='suspended')::int AS suspended, count(*) FILTER (WHERE status='soft_deleted')::int AS "softDeleted"
      FROM palonex_private.identity_user WHERE $1 OR status<>'soft_deleted'`, [includeDeleted]);
  return rows[0];
}

type PublicAccount = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  createdAt: Date;
  status: LifecycleState;
};

const publicAccountFields = `id, CASE WHEN status='soft_deleted' THEN 'Deleted account' ELSE name END AS name,
  CASE WHEN status='soft_deleted' THEN '' ELSE email END AS email,
  CASE WHEN status='soft_deleted' THEN false ELSE "emailVerified" END AS "emailVerified","createdAt",status`;

export async function identityDetail(id: string, includeDeleted = false) {
  const { rows: [account] } = await getDatabase().query<PublicAccount>(`
    SELECT ${publicAccountFields} FROM palonex_private.identity_user WHERE id=$1 AND ($2 OR status<>'soft_deleted')`, [id, includeDeleted]);
  return account ?? null;
}

export async function identityListing(search: string, page: number, includeDeleted = false) {
  const { rows } = await getDatabase().query<PublicAccount>(`
    SELECT ${publicAccountFields} FROM palonex_private.identity_user
    WHERE ($3 OR status<>'soft_deleted') AND ($1='' OR
      (status='soft_deleted' AND id=$1) OR
      (status<>'soft_deleted' AND strpos(lower(concat_ws(' ',name,email,id)),lower($1))>0))
    ORDER BY "createdAt" DESC,id DESC LIMIT 26 OFFSET $2`, [search, (page - 1) * 25, includeDeleted]);
  return { items: rows.slice(0, 25), more: rows.length > 25 };
}
