import { cache } from "react";
import { notFound } from "next/navigation";
import { InsightsListing } from "@/features/insights/public";
import { slug as validSlug } from "@/features/insights/schema";
import { insightCategories } from "@/lib/server/insights";

export const dynamic = "force-dynamic";
const categoryBySlug = cache(async (slug: string) => {
  if (validSlug.safeParse(slug).success) {
    const category = (await insightCategories()).find(item => item.slug === slug);
    if (category) return category;
  }
  notFound();
});

export async function generateMetadata({ params }: PageProps<"/insights/category/[slug]">) {
  const category = await categoryBySlug((await params).slug);
  return { title: `${category.name} Insights`, alternates: { canonical: `/insights/category/${category.slug}` } };
}

export default async function Category({ params, searchParams }: PageProps<"/insights/category/[slug]">) {
  const category = await categoryBySlug((await params).slug);
  return <InsightsListing params={await searchParams} title={category.name} category={category.slug} path={`/insights/category/${category.slug}`} />;
}
