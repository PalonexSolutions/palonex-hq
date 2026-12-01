import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { PageIntro } from "@/components/site";
import { dateTime } from "@/features/admin/view";
import { ApplyForm } from "@/features/internhub/forms";
import { slug } from "@/features/internhub/schema";
import { label } from "@/features/internhub/view";
import { candidateProfile, opportunity } from "@/lib/server/internhub";
import { currentIdentity } from "@/lib/server/identity-auth";

export const dynamic = "force-dynamic";
const find = cache(async (key:string)=>{
  const item = slug.safeParse(key).success ? await opportunity(key) : null;
  if (!item) notFound();
  return item;
});
export async function generateMetadata({params}:PageProps<"/internhub/opportunities/[slug]">):Promise<Metadata> {
  const item = await find((await params).slug);
  const url = `/internhub/opportunities/${item.slug}`;
  const description = item.description.slice(0,160);
  return {title:item.title,description,alternates:{canonical:url},openGraph:{title:item.title,description,url,type:"website",siteName:"PaLoNex"}};
}
export default async function OpportunityDetail({params}:PageProps<"/internhub/opportunities/[slug]">) {
  const item = await find((await params).slug);
  const candidate = await currentIdentity(new Headers(await headers()));
  const profile = candidate ? await candidateProfile(candidate.id) : null;
  const groups = [["Responsibilities",item.responsibilities],["Required skills",item.skills],
    ["Eligibility",item.eligibility],["Education",item.education]];
  return <div className="shell content-page internhub-workspace">
    <Link className="text-link" href="/internhub/opportunities">All open opportunities</Link>
    <PageIntro label={item.department} title={item.title}>{item.description}</PageIntro>
    <p>{item.duration} · {label(item.arrangement)}{item.location?` · ${item.location}`:""}</p>
    {item.openings!=null && <p>Confirmed openings: {item.openings}</p>}
    <p>Applications close {dateTime(item.closes_at)}</p>
    {groups.map(([title,body])=>body&&<section className="card admin-section" key={title}><h2>{title}</h2><p className="internhub-text">{body}</p></section>)}
    <section className="card admin-section">
      <h2>Apply</h2>
      {!candidate?<p><Link className="text-link" href="/login">Sign in with a verified account</Link> to apply.</p>
        :!profile?<p><Link className="text-link" href="/internhub/profile">Complete your candidate profile</Link> before applying.</p>
        :<ApplyForm slug={item.slug}/>}
    </section>
  </div>;
}
