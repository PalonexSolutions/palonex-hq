import assert from "node:assert/strict";
import { test } from "node:test";
import { validatePrivatePDF, privateDocumentLimit } from "../../lib/server/private-storage.ts";
import { capabilityAllowed } from "../../lib/server/staff-capabilities.ts";
import { apiRequest } from "../../lib/server/http.ts";

test("capabilities are scoped to their module and reject unknown roles",()=>{
  assert.equal(capabilityAllowed("connect","viewer","read"),true);
  assert.equal(capabilityAllowed("connect","viewer","edit"),false);
  assert.equal(capabilityAllowed("internhub","manager","documents"),true);
  assert.equal(capabilityAllowed("products","publisher","documents"),false);
  assert.equal(capabilityAllowed("connect","publisher","manage"),false);
  assert.equal(capabilityAllowed("connect","constructor","read"),false);
});
test("private PDF validation bounds bytes, names, types and signatures",()=>{
  const sample = Buffer.from("%PDF-1.7\nSynthetic test fixture\n%%EOF\n");
  assert.deepEqual(validatePrivatePDF(sample,"Example.pdf","application/pdf"),sample);
  assert.throws(()=>validatePrivatePDF(sample,"../sample.pdf","application/pdf"),{status:415});
  assert.throws(()=>validatePrivatePDF(sample,"sample.pdf","text/html"),{status:415});
  assert.throws(()=>validatePrivatePDF(Buffer.from("%PDF-1.7\n"),"sample.pdf","application/pdf"),{status:415});
  assert.throws(()=>validatePrivatePDF(Buffer.alloc(privateDocumentLimit+1),"sample.pdf","application/pdf"),{status:413});
});
test("API correlation uses a generated ID and preserves the response shape",async()=>{
  const ctx = apiRequest("test.core");
  const response = ctx.json({ok:true});
  assert.equal(response.headers.get("x-request-id"),ctx.requestId);
  assert.match(ctx.requestId,/^[a-f0-9-]{36}$/);
  assert.equal(response.headers.get("cache-control"),"no-store");
  assert.deepEqual(await response.json(),{ok:true});
});

test("staff capability matrix grants only the listed operations", () => {
  const expected = {
    accounts: { manager: ["read","manage"], security: ["read","manage","security_read","revoke_sessions","require_password_reset","audit_read"], email: ["read","email_read","send_password_reset","resend_verification","verify_email"], lifecycle: ["read","read_lifecycle","retention_read","suspend","reactivate","soft_delete","recover"], activity_viewer: ["read","activity_read"], activity_operator: ["read","activity_read","activity_detail","operations_read"] },
    operations: { agent: ["read","edit"], manager: ["read","edit","manage","report"] },
    insights: { writer: ["read","edit"], editor: ["read","edit","publish"], administrator: ["read","edit","publish","manage"] },
    products: { editor: ["read","edit"], publisher: ["read","edit","publish","manage"] },
    internhub: { reviewer: ["read","edit","documents"], manager: ["read","edit","manage","report","documents"] },
    connect: { viewer: ["read"], reviewer: ["read","edit"], manager: ["read","edit","manage","report","documents"] },
  } as const;
  const roles = new Set(Object.values(expected).flatMap(module=>Object.keys(module)));
  for (const area of Object.keys(expected) as (keyof typeof expected)[]) {
    const scoped: Readonly<Record<string, readonly string[]>> = expected[area];
    for (const role of [null,...roles]) {
      for (const action of ["read","edit","manage","report","publish","documents","security_read","revoke_sessions","require_password_reset","audit_read","email_read","send_password_reset","resend_verification","verify_email","read_lifecycle","retention_read","suspend","reactivate","soft_delete","recover","activity_read","activity_detail","operations_read"] as const) {
        assert.equal(capabilityAllowed(area,role,action),Boolean(role && scoped[role]?.includes(action)),`${area}/${role}/${action}`);
      }
    }
  }
});
