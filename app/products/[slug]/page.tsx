import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { productPath } from "@/features/ecosystem";
import { ProductDetail } from "@/features/products/detail";
import { productSlug, productStatusLabels } from "@/features/products/schema";
import { publicProduct, publicProducts } from "@/lib/server/products";

export const dynamic = "force-dynamic";

const getProduct = cache(async (slug: string) => {
  const product = productSlug.safeParse(slug).success ? await publicProduct(slug) : undefined;
  if (!product) notFound();
  return product;
});

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const product = await getProduct((await params).slug);
  const title = product.seo_title ?? `${product.name} ${product.status === "concept" ? "AI concept" : productStatusLabels[product.status]}`;
  const description = product.seo_description ?? product.description;
  const url = productPath(product.slug);
  return { title, description, alternates: { canonical: url },
    openGraph: { title, description, url, type: "website", siteName: "PaLoNex" } };
}

export default async function ProductPage({ params }: PageProps<"/products/[slug]">) {
  const product = await getProduct((await params).slug);
  const products = await publicProducts();
  const next = products.length > 1 ? products[(products.findIndex(item => item.slug === product.slug) + 1) % products.length] : undefined;
  const markup = JSON.stringify({
    "@context": "https://schema.org", "@type": "WebPage",
    name: product.name, description: product.description,
    url: `https://palonexsolutions.in${productPath(product.slug)}`,
    about: { "@type": "Thing", name: product.name },
  }).replace(/</g, "\\u003c");
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: markup }} />
    <ProductDetail product={product} next={next} />
  </>;
}
