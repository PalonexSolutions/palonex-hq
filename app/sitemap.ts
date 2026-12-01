import type { MetadataRoute } from "next";
import { productPath } from "@/features/ecosystem";
import { toolPath, tools } from "@/features/tools/catalog";
import { getPublicProductSlugs } from "@/lib/server/products";
import { publicInsightSlugs } from "@/lib/server/insights";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = "https://palonexsolutions.in";
  const paths = ["", "/about", "/products", "/labs", "/insights", "/opportunities", "/contact", "/internhub",
    "/connect", "/privacy", "/tools", ...tools.map(({ slug }) => toolPath(slug))];
  const [articles, products] = process.env.DATABASE_URL ? await Promise.all([publicInsightSlugs(), getPublicProductSlugs()]) : [[], []];
  return [
    ...paths.map(path => ({ url: new URL(path, origin).href })),
    ...products.map(product => ({ url: new URL(productPath(product.slug), origin).href, lastModified: product.updated_at })),
    ...articles.map(article => ({ url: new URL(`/insights/${article.slug}`, origin).href, lastModified: article.updated_at })),
  ];
}
