import { cache } from "react";
import { notFound } from "next/navigation";
import { InsightsListing } from "@/features/insights/public";
import { slug as validSlug } from "@/features/insights/schema";
import { listInsights } from "@/lib/server/insights";

export const dynamic = "force-dynamic";
const checkTag = cache(async (slug: string) => {
  if (!validSlug.safeParse(slug).success || !(await listInsights({ q: "", tag: slug, page: 1 }, false)).articles.length) notFound();
  return slug;
});

export async function generateMetadata({ params }: PageProps<"/insights/tag/[slug]">) {
  const tag = await checkTag((await params).slug);
  return { title: `${tag.replaceAll("-", " ")} Insights`, alternates: { canonical: `/insights/tag/${tag}` } };
}

export default async function Tag({ params, searchParams }: PageProps<"/insights/tag/[slug]">) {
  const tag = await checkTag((await params).slug);
  return <InsightsListing params={await searchParams} title={`Tagged ${tag.replaceAll("-", " ")}`} tag={tag} path={`/insights/tag/${tag}`} />;
}
