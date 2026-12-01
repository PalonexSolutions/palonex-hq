import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";

const database = process.env.TEST_DATABASE_URL;
const origin = "http://127.0.0.1:3100";
const headers = {Origin:origin};
test.skip(!database||!process.env.PUBLIC_AUTH_SECRET||!process.env.BETTER_AUTH_SECRET,"Requires local migrated PostgreSQL and account configuration.");

test("InternHub separates candidate and recruiter sessions and protects submitted details",async({browser,page,request},info)=>{
  test.setTimeout(60_000);
  if (!database||!["localhost","127.0.0.1"].includes(new URL(database).hostname)) throw new Error("Use only local PostgreSQL.");
  const db = new pg.Client({connectionString:database});
  const candidate = randomUUID(), staff = randomUUID(), unverified = randomUUID(), password = randomUUID();
  const email = `${candidate}@example.test`, staffEmail = `${staff}@example.test`;
  const slug = `browser-intern-${candidate}`, title = `Synthetic internship ${candidate}`;
  const manager = await browser.newContext({baseURL:origin});
  const day = (offset:number)=>new Date(Date.now()+offset*86_400_000).toISOString();
  const postOpportunity = () => "/api/admin/internhub/opportunity";
  const input = {slug,title,department:"Fixture recruitment",description:"Synthetic role for isolated tests",responsibilities:"Synthetic tasks",
    skills:"Synthetic skills",eligibility:"Synthetic requirements",education:"",duration:"Fixture duration",location:"",openings:null,
    arrangement:"remote",opens_at:day(-1),closes_at:day(2),status:"draft",version:0};
  await db.connect();
  try {
    await page.goto("/internhub/dashboard");
    await expect(page).toHaveURL("/login");
    expect((await request.post(postOpportunity(),{headers,data:input})).status()).toBe(401);
    expect((await request.post("/api/internhub/profile",{headers,data:{}})).status()).toBe(401);
    await page.goto("/internhub/register");
    await expect(page).toHaveURL("/register");
    const hash = await hashPassword(password);
    for (const [id,verified] of [[candidate,true],[unverified,false]] as const) {
      await db.query(`INSERT INTO palonex_private.identity_user (id,name,email,"emailVerified","createdAt","updatedAt","consentVersion","consentedAt")
        VALUES ($1,'Candidate fixture',$2,$3,now(),now(),'fixture',now())`,[id,`${id}@example.test`,verified]);
      await db.query(`INSERT INTO palonex_private.identity_account (id,"accountId","providerId","userId",password,"createdAt","updatedAt")
        VALUES ($1,$2,'credential',$2,$3,now(),now())`,[randomUUID(),id,hash]);
    }
    await db.query(`INSERT INTO palonex_private.admin_user (id,name,email,"emailVerified","createdAt","updatedAt")
      VALUES ($1,'Recruiter fixture',$2,true,now(),now())`,[staff,staffEmail]);
    await db.query(`INSERT INTO palonex_private.admin_account (id,"accountId","providerId","userId",password,"createdAt","updatedAt")
      VALUES ($1,$2,'credential',$2,$3,now(),now())`,[randomUUID(),staff,hash]);
    await db.query("INSERT INTO palonex_private.admin_staff(user_id) VALUES ($1)",[staff]);
    expect((await request.post("/api/identity/login",{headers,data:{email:`${unverified}@example.test`,password}})).status()).toBe(403);
    expect((await manager.request.post("/api/admin/session",{headers,data:{email:staffEmail,password}})).status()).toBe(200);
    expect((await manager.request.post("/api/internhub/profile",{headers,data:{}})).status()).toBe(401);
    expect((await manager.request.post(postOpportunity(),{headers,data:input})).status()).toBe(403);
    await db.query("UPDATE palonex_private.admin_staff SET recruitment_role='manager' WHERE user_id=$1",[staff]);
    const save = (changes:object)=>manager.request.post(postOpportunity(),{headers,data:{...input,...changes}});
    expect((await save({})).status()).toBe(200);
    expect((await request.get(`/internhub/opportunities/${slug}`)).status()).toBe(404);
    expect(await (await request.get("/sitemap.xml")).text()).not.toContain(slug);
    expect((await save({status:"published",version:1})).status()).toBe(200);
    expect(await (await request.get("/sitemap.xml")).text()).toContain(slug);

    await page.emulateMedia({colorScheme:info.project.name==="mobile"?"light":"dark"});
    await page.goto("/internhub/login");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password",{exact:true}).fill(password);
    await page.getByRole("button",{name:"Log in",exact:true}).click();
    await expect(page).toHaveURL("/account");
    expect((await page.request.post(postOpportunity(),{headers,data:input})).status()).toBe(401);
    await page.getByRole("link",{name:"Open InternHub"}).click();
    await expect(page.getByRole("heading",{name:"Candidate dashboard"})).toBeVisible();
    await page.getByRole("link",{name:"Edit profile"}).click();
    await page.getByLabel("Degree or education").fill("Test education");
    await page.getByLabel("Institution").fill("Test learning institution");
    await page.getByLabel("Relevant skills").fill("Test engineering skills");
    await page.getByRole("button",{name:"Save profile"}).click();
    await expect(page.getByText("Your profile is ready to use in applications.")).toBeVisible();

    await page.goto("/internhub/opportunities");
    await page.getByLabel("Search opportunities").fill(candidate);
    await page.getByRole("combobox",{name:"Work arrangement"}).selectOption("remote");
    await page.getByRole("button",{name:"Apply filters"}).click();
    await page.getByRole("link",{name:title}).click();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href",`https://palonexsolutions.in/internhub/opportunities/${slug}`);
    await page.getByLabel("Statement of interest").fill("<script>alert(1)</script>");
    await page.getByRole("checkbox").check();
    await page.getByRole("button",{name:"Submit application"}).click();
    await expect(page).toHaveURL(/\/internhub\/applications\/[0-9a-f-]+$/);
    await expect(page.getByRole("heading",{name:"Application updates"})).toBeVisible();
    const id = new URL(page.url()).pathname.split("/").at(-1);
    const privatePage = await page.request.get(`/internhub/applications/${id}`);
    expect(privatePage.headers()["x-robots-tag"]).toContain("noindex");
    expect(privatePage.headers()["cache-control"]).toContain("no-store");
    expect((await page.request.post("/api/internhub/apply",{headers,data:{opportunity:slug,statement:"",consent:true}})).status()).toBe(409);
    expect((await page.request.post(`/api/admin/internhub/review`,{headers,data:{id,change:{action:"note",note:"Denied"}}})).status()).toBe(401);
    const review = (change:object)=>manager.request.post("/api/admin/internhub/review",{headers,data:{id,change}});
    expect((await review({action:"note",note:"Private browser evaluation"})).status()).toBe(200);
    expect((await review({action:"status",from:"submitted",to:"under_review"})).status()).toBe(200);
    expect((await review({action:"status",from:"under_review",to:"shortlisted"})).status()).toBe(200);
    expect((await review({action:"interview",scheduled_at:day(1),time_zone:"Asia/Kolkata",kind:"phone",
      details:"Browser interview fixture",interviewer:staff,invite:true})).status()).toBe(200);
    await page.reload();
    await expect(page.getByText("Browser interview fixture")).toBeVisible();
    await expect(page.getByText("Private browser evaluation")).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const recruiterPage = await manager.newPage();
    await recruiterPage.goto(`/admin/internhub/applications/${id}`);
    await expect(recruiterPage.getByText("Private browser evaluation")).toBeVisible();
    await expect(recruiterPage.getByText("<script>alert(1)</script>",{exact:true})).toBeVisible();
    await expect(recruiterPage.locator(".internhub-text script")).toHaveCount(0);
    expect((await page.request.post("/api/internhub/withdraw",{headers,data:{id}})).status()).toBe(200);
    await page.reload();
    await expect(page.getByText(/Status: withdrawn/)).toBeVisible();
    expect((await save({status:"closed",version:2})).status()).toBe(200);
    expect((await page.request.post("/api/internhub/apply",{headers,data:{opportunity:slug,statement:"",consent:true}})).status()).toBe(409);
    const logout = await page.request.post("/api/identity/logout",{headers,data:{}});
    expect(logout.status()).toBe(200);
    await page.goto("/internhub/dashboard");
    await expect(page).toHaveURL("/login");
  } finally {
    await manager.close();
    await db.query("DELETE FROM palonex_private.identity_user WHERE id=ANY($1::text[])",[[candidate,unverified]]);
    await db.query("DELETE FROM palonex_private.intern_audit WHERE opportunity=$1",[slug]);
    await db.query("DELETE FROM palonex_private.intern_opportunity WHERE slug=$1",[slug]);
    await db.query("DELETE FROM palonex_private.admin_user WHERE id=$1",[staff]);
    await db.end();
  }
});
