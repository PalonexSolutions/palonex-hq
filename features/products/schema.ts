import { z } from "zod";

export const productStatuses = ["concept", "research", "development", "beta", "available", "maintenance", "discontinued"] as const;
export type ProductStatus = typeof productStatuses[number];
export const productStatusLabels: Record<ProductStatus, string> = {
  concept: "Concept", research: "Research", development: "In development", beta: "Beta",
  available: "Available", maintenance: "Maintenance", discontinued: "Discontinued",
};
export const productTransitions: Record<ProductStatus, readonly ProductStatus[]> = {
  concept: ["research", "development", "discontinued"],
  research: ["concept", "development", "discontinued"],
  development: ["research", "beta", "discontinued"],
  beta: ["development", "available", "maintenance", "discontinued"],
  available: ["maintenance", "discontinued"],
  maintenance: ["beta", "available", "discontinued"],
  discontinued: [],
};
export const productRoles = ["editor", "publisher"] as const;
export type ProductRole = typeof productRoles[number];
export const productMotifs = ["rings", "blocks", "grid", "steps", "lens", "calendar", "waves"] as const;
export const productSlug = z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const text = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f]+$/u);
const detail = z.strictObject({ title: text(100), text: text(500) });
const details = z.array(detail).min(1).max(10);

export const destinationURL = z.string().max(500).refine(value => {
  // Require a public DNS-style host and a canonical HTTPS URL. Approval checks ownership separately.
  if (!/^https:\/\/[a-z0-9.-]+(?:\/|$)/u.test(value) || /[\\\s\x00-\x1f\x7f]/u.test(value)) return false;
  const url = URL.parse(value);
  if (!url || url.href !== value || url.username || url.password || url.port || url.search || url.hash) return false;
  const labels = url.hostname.split(".");
  return labels.length > 1 && labels.every(part => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/u.test(part)) &&
    /^[a-z]{2,63}$/u.test(labels.at(-1) ?? "") && !/\.(?:localhost|local|internal|test|example|invalid|onion)$/u.test(url.hostname);
}, "Use a canonical HTTPS URL on a public hostname, with no query or fragment.");

export const categoryInput = z.strictObject({ slug: productSlug, name: text(100) });

export const productInput = z.strictObject({
  slug: productSlug.refine(value => !["new", "categories"].includes(value)), name: text(120), category: productSlug, description: text(320), headline: text(150),
  motif: z.enum(productMotifs), problem: text(1600), solution: text(1600), audience: text(1000),
  capabilities: details, use_cases: details, use_cases_first: z.boolean(), direction: text(1600),
  status: z.enum(productStatuses), published: z.boolean(), featured: z.boolean(),
  sort_order: z.number().int().min(0).max(32_767),
  application_url: destinationURL.nullable(), website_url: destinationURL.nullable(),
  seo_title: text(90).nullable(), seo_description: text(320).nullable(),
  version: z.number().int().min(0).max(2_147_483_646),
});
export type ProductInput = z.infer<typeof productInput>;
export type Product = Omit<ProductInput, "published" | "version"> & { category_name: string; updated_at: Date };
