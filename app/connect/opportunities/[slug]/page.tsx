import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { PageIntro } from "@/components/site";
import { slug } from "@/features/connect/schema";
import { getOpportunity } from "@/lib/server/connect";

export const dynamic = "force-dynamic";
const find = cache(async (key:string)=>{
  const item = slug.safeParse(key).success?await getOpportunity(key):null;
  if (!item) notFound();
  return item;
});
export async function generateMetadata({params}:PageProps<"/connect/opportunities/[slug]">):Promise<Metadata> {
  const item = await find((await params).slug);
  const url = `/connect/opportunities/${item.slug}`;
  const description = item.description.slice(0,160);
  return {title:item.title,description,alternates:{canonical:url},
    openGraph:{title:item.title,description,url,type:"website",siteName:"PaLoNex"}};
}
export default async function Opportunity({params}:PageProps<"/connect/opportunities/[slug]">) {
  const item = await find((await params).slug);
  return <div className="shell content-page connect-workspace">
    <Link className="text-link" href="/connect/opportunities">All opportunities</Link>
    <PageIntro label={item.kind} title={item.title}>{item.description}</PageIntro>
    <section className="card admin-section"><h2>Eligibility and participation</h2><p className="connect-text">{item.eligibility}</p></section>
    <Link className="button primary" href={`/connect/requests/new?opportunity=${item.slug}`}>Propose a collaboration</Link>
  </div>;
}
