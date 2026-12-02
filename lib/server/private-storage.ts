import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { getDatabase, transaction } from "./database.ts";
import { canStaff } from "./staff-capabilities.ts";
import { HttpError } from "./http.ts";

export const privateDocumentLimit = 5 * 1024 * 1024;
export type DocumentModule = "internhub"|"connect";
export type DocumentActor = {id:string;kind:"public"|"staff"};

// Keys and bytes stay server-side. Implementations must bound reads and enforce a
// private bucket. The composed service expects the adapter to time out locally.
export interface PrivateObjectProvider {
  put(key: string, bytes: Uint8Array, contentType: "application/pdf"): Promise<void>;
  get(key: string, maxBytes: number): Promise<Uint8Array>;
  remove(key: string): Promise<void>;
}

type Reference = {id:string;object_key:string;owner_id:string;module:DocumentModule;resource_id:string;size_bytes:number;sha256:string};
const resources = {
  internhub: {table:"intern_application",column:"candidate_id",condition:""},
  connect: {table:"connect_request",column:"owner_id",condition:" AND submitted_at IS NOT NULL"},
} as const;
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export function validatePrivatePDF(bytes: Uint8Array, filename: string, mime: string) {
  if (bytes.byteLength > privateDocumentLimit) throw new HttpError(413,"The document exceeds 5 MiB.");
  if (mime !== "application/pdf" || !/^[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,100}\.pdf$/i.test(filename)) {
    throw new HttpError(415,"Choose a PDF document with a valid filename.");
  }
  const data = Buffer.from(bytes);
  if (!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(data.subarray(0,10).toString("latin1")) ||
    !/(?:\r|\n)%%EOF[\t\r\n ]*$/.test(data.subarray(-1024).toString("latin1"))) {
    throw new HttpError(415,"The file does not match the expected PDF signature.");
  }
  return data;
}

async function resourceOwned(client: PoolClient,module: DocumentModule,resource: string,owner: string) {
  const {table,column,condition} = resources[module];
  const result = await client.query(`SELECT id FROM palonex_private.${table}
    WHERE id=$1 AND ${column}=$2${condition} FOR SHARE`,[resource,owner]);
  return Boolean(result.rowCount);
}

async function logAccess(client: PoolClient,id: string,actor: DocumentActor,action: "stored"|"downloaded") {
  await client.query(`INSERT INTO palonex_private.private_document_audit(document_id,actor_id,actor_kind,action)
    VALUES($1,$2,$3,$4)`,[id,actor.id,actor.kind,action]);
}

// Invoke only with an actor derived from the intended verified public or staff
// session. Supply a dedicated, restricted storage connection when activated.
export function privateDocuments(pool: ReturnType<typeof getDatabase>,provider: PrivateObjectProvider) {
  return {
    async store(actor: DocumentActor,module: DocumentModule,resource: string,upload: {
      bytes:Uint8Array;filename:string;mime:string;
    }) {
      if (actor.kind!=="public") throw new HttpError(403,"Only the owner can attach a document.");
      const data = validatePrivatePDF(upload.bytes,upload.filename,upload.mime);
      const id = randomUUID(),key = randomUUID(),digest = sha256(data);
      let writeAttempted = false;
      try {
        return await transaction(async client=>{
          if (!await resourceOwned(client,module,resource,actor.id)) throw new HttpError(404,"Document destination not found.");
          writeAttempted = true;
          try { await provider.put(key,data,"application/pdf"); }
          catch { throw new HttpError(503,"Private storage is temporarily unavailable."); }
          await client.query(`INSERT INTO palonex_private.private_document(id,object_key,owner_id,module,resource_id,size_bytes,sha256)
            VALUES($1,$2,$3,$4,$5,$6,$7)`,[id,key,actor.id,module,resource,data.byteLength,digest]);
          await logAccess(client,id,actor,"stored");
          return id;
        },pool);
      } catch(error) {
        // If COMMIT is ambiguous, leave the private object until reconciliation.
        if (writeAttempted) {
          try {
            const existing = await pool.query("SELECT id FROM palonex_private.private_document WHERE id=$1",[id]);
            if (!existing.rowCount) await provider.remove(key);
          } catch { console.error(JSON.stringify({event:"storage.cleanup_deferred"})); }
        }
        throw error;
      }
    },

    async download(actor: DocumentActor,id: string) {
      return transaction(async client=>{
        const {rows:[ref]} = await client.query<Reference>("SELECT * FROM palonex_private.private_document WHERE id=$1",[id]);
        const allowed = ref && (actor.kind==="public" ? actor.id===ref.owner_id : await canStaff(actor.id,ref.module,"documents"));
        if (!allowed || !await resourceOwned(client,ref.module,ref.resource_id,ref.owner_id)) {
          throw new HttpError(404,"Document not found.");
        }
        let bytes: Uint8Array;
        try { bytes = await provider.get(ref.object_key,ref.size_bytes); }
        catch { throw new HttpError(503,"Private storage is temporarily unavailable."); }
        if (bytes.byteLength!==ref.size_bytes || sha256(bytes)!==ref.sha256) throw new HttpError(503,"Private document integrity check failed.");
        await logAccess(client,id,actor,"downloaded");
        return {bytes,headers:{
          "Content-Type":"application/pdf",
          "Content-Disposition":'attachment; filename="document.pdf"',
          "Cache-Control":"private, no-store",
          "X-Content-Type-Options":"nosniff",
        }};
      },pool);
    },
  };
}
