import type { MetadataRoute } from "next";
import { productPath, products } from "@/features/ecosystem";
import { toolPath, tools } from "@/features/tools/catalog";
import { publicInsightSlugs } from "@/lib/server/insights";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = "https://palonexsolutions.in";
  const paths = ["", "/about", "/products", "/labs", "/insights", "/opportunities", "/contact", "/internhub",
    "/connect", "/privacy", "/tools", ...tools.map(({ slug }) => toolPath(slug)), ...products.map(({ slug }) => productPath(slug))];
  const articles = process.env.DATABASE_URL ? await publicInsightSlugs() : [];
  return [
    ...paths.map(path => ({ url: new URL(path, origin).href })),
    ...articles.map(article => ({ url: new URL(`/insights/${article.slug}`, origin).href, lastModified: article.updated_at })),
  ];
}
