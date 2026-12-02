import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import pg from "pg";
import { transaction } from "../../lib/server/database.ts";
import { setupCoreFixture } from "./core-fixture.ts";
import { setStaffRole,canStaff } from "../../lib/server/staff-capabilities.ts";
import { markNotificationRead,notificationInbox,notifyPublicAccount,setNotificationPreference } from "../../lib/server/platform-notifications.ts";
import { privateDocuments, type PrivateObjectProvider } from "../../lib/server/private-storage.ts";

const url=process.env.TEST_DATABASE_URL;
if (!url||!["127.0.0.1","localhost"].includes(new URL(url).hostname)) throw new Error("Use local PostgreSQL.");
process.env.DATABASE_URL=url;

test("Core notifications commit atomically, honor preferences, deduplicate, and remain owner-only",async()=>{
  const pool=new pg.Pool({connectionString:url,allowExitOnIdle:true});
  const fixture=await setupCoreFixture(pool);
  const source = ()=>BigInt("0x"+randomBytes(7).toString("hex")).toString();
  const event={owner:fixture.owner,module:"internhub",resource:fixture.resource,source:source(),kind:"activity"} as const;
  try {
    await assert.rejects(transaction(async client=>{
      await notifyPublicAccount(client,event);
      assert.equal((await notificationInbox(fixture.owner)).items.length,0);
      throw new Error("Rollback fixture");
    },pool),/Rollback fixture/);
    assert.equal((await notificationInbox(fixture.owner)).items.length,0);
    await transaction(async client=>{
      await notifyPublicAccount(client,event);
      await notifyPublicAccount(client,event);
    },pool);
    const [item]= (await notificationInbox(fixture.owner)).items;
    assert.equal((await notificationInbox(fixture.owner)).items.length,1);
    assert.equal((await notificationInbox(fixture.other)).items.length,0);
    await assert.rejects(markNotificationRead(fixture.other,item.id),{status:404});
    await markNotificationRead(fixture.owner,item.id);
    const read=(await notificationInbox(fixture.owner)).items[0].read_at;
    await markNotificationRead(fixture.owner,item.id);
    assert.deepEqual((await notificationInbox(fixture.owner)).items[0].read_at,read);
    await setNotificationPreference(fixture.owner,"internhub",false);
    await transaction(async client=>{
      await notifyPublicAccount(client,{...event,source:source()});
      await notifyPublicAccount(client,{...event,module:"connect",source:source()});
    },pool);
    assert.equal((await notificationInbox(fixture.owner)).items.filter(row=>row.module==="internhub").length,1);
    assert.equal((await notificationInbox(fixture.owner)).items.filter(row=>row.module==="connect").length,1);
  } finally {
    await fixture.cleanup();
    await pool.end();
  }
});

test("Core roles are auditable and private storage enforces the intended resource and owner",async()=>{
  const pool=new pg.Pool({connectionString:url,allowExitOnIdle:true});
  const fixture=await setupCoreFixture(pool);
  const objects=new Map<string,Uint8Array>();
  let failWrite = false;
  let failRead = false;
  let reads = 0;
  const provider:PrivateObjectProvider={
    async put(key,bytes) {
      objects.set(key,Uint8Array.from(bytes));
      if (failWrite) throw new Error("Synthetic provider error");
    },
    async get(key,maxBytes) {
      reads++;
      if (failRead) throw new Error("Synthetic read failure");
      const data=objects.get(key);
      if (!data||data.length>maxBytes) throw new Error("Unavailable");
      return data;
    },
    async remove(key) { objects.delete(key); },
  };
  const documents=privateDocuments(pool,provider);
  const upload={bytes:Buffer.from("%PDF-1.7\nSynthetic core test\n%%EOF\n"),filename:"example.pdf",mime:"application/pdf"};
  const owner={id:fixture.owner,kind:"public"} as const;
  const stranger={id:fixture.other,kind:"public"} as const;
  const staff={id:fixture.staff,kind:"staff"} as const;
  try {
    await assert.rejects(setStaffRole(pool,"products",fixture.staffEmail,"manager"),{status:400});
    await setStaffRole(pool,"connect",fixture.staffEmail,"manager");
    assert.equal(await canStaff(fixture.staff,"connect","manage"),true);
    assert.equal(await canStaff(fixture.staff,"internhub","documents"),false);
    assert.equal(await canStaff(fixture.owner,"connect","read"),false);
    await assert.rejects(documents.store(stranger,"internhub",fixture.resource,upload),{status:404});
    assert.equal(objects.size,0);
    failWrite=true;
    await assert.rejects(documents.store(owner,"internhub",fixture.resource,upload),{status:503});
    assert.equal(objects.size,0);
    failWrite=false;
    const id=await documents.store(owner,"internhub",fixture.resource,upload);
    assert.equal(objects.size,1);
    assert.notEqual([...objects.keys()][0],id);
    await assert.rejects(documents.download(stranger,id),{status:404});
    await assert.rejects(documents.download(staff,id),{status:404});
    assert.equal(reads,0);
    const result=await documents.download(owner,id);
    assert.deepEqual(Buffer.from(result.bytes),upload.bytes);
    assert.equal(result.headers["Content-Disposition"],'attachment; filename="document.pdf"');
    failRead=true;
    await assert.rejects(documents.download(owner,id),{status:503});
    failRead=false;
    const key=[...objects.keys()][0];
    const actual=objects.get(key)!;
    objects.set(key,new Uint8Array(actual.length));
    await assert.rejects(documents.download(owner,id),{status:503});
    objects.set(key,actual);
    await setStaffRole(pool,"internhub",fixture.staffEmail,"reviewer");
    await documents.download(staff,id);
    await setStaffRole(pool,"internhub",fixture.staffEmail,null);
    await assert.rejects(documents.download(staff,id),{status:404});
    const audit=await pool.query("SELECT module,previous_role,next_role FROM palonex_private.staff_access_audit WHERE target_id=$1 ORDER BY id",[fixture.staff]);
    assert.deepEqual(audit.rows,[
      {module:"connect",previous_role:null,next_role:"manager"},
      {module:"internhub",previous_role:null,next_role:"reviewer"},
      {module:"internhub",previous_role:"reviewer",next_role:null},
    ]);
    assert.deepEqual((await pool.query("SELECT action FROM palonex_private.private_document_audit WHERE document_id=$1 ORDER BY id",[id])).rows,
      [{action:"stored"},{action:"downloaded"},{action:"downloaded"}]);
  } finally {
    await fixture.cleanup();
    await pool.end();
  }
});
