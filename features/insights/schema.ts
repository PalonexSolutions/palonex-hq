import { z } from "zod";

export const publishingRoles = ["writer", "editor", "administrator"] as const;
export type PublishingRole = typeof publishingRoles[number];
export const statuses = ["draft", "in_review", "scheduled", "published", "archived"] as const;
export type Status = typeof statuses[number];
export const slug = z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const coverPath = z.string().max(120).regex(/^\/insights\/media\/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:png|webp|jpe?g)$/);
export const categoryInput = z.strictObject({ slug, name: z.string().trim().min(1).max(100) });
export const articleInput = z.strictObject({
  slug, title: z.string().trim().min(1).max(160),
  excerpt: z.string().trim().min(1).max(320),
  body: z.string().trim().min(1).max(40_000),
  author: z.string().trim().min(1).max(120),
  category: slug,
  tags: z.array(slug).max(10).transform(tags => [...new Set(tags)]),
  cover: z.union([z.literal(""), coverPath]),
  cover_alt: z.string().trim().max(240),
  featured: z.boolean(),
  version: z.number().int().nonnegative().max(2_147_483_646),
  action: z.enum(["save", "review", "publish", "schedule", "archive"]),
  publication_at: z.iso.datetime().optional(),
}).refine(value => !value.cover || Boolean(value.cover_alt), { path: ["cover_alt"] });
export type ArticleInput = z.infer<typeof articleInput>;

export type ListingFilters = { q: string; page: number; category?: string; tag?: string };

export function listingFilters(params: Record<string, string | string[] | undefined>): ListingFilters {
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const page = typeof params.page === "string" && /^[1-9]\d{0,3}$/.test(params.page) ? Number(params.page) : 1;
  return { q, page, category: slug.safeParse(params.category).data, tag: slug.safeParse(params.tag).data };
}
