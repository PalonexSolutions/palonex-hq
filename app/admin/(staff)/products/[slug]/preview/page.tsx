import Link from "next/link";
import { notFound } from "next/navigation";
import { productPage } from "@/features/products/access";
import { ProductDetail } from "@/features/products/detail";
import { productSlug } from "@/features/products/schema";
import { productForStaff } from "@/lib/server/products";

export default async function ProductPreview({ params }: PageProps<"/admin/products/[slug]/preview">) {
  const actor = await productPage();
  const slug = productSlug.safeParse((await params).slug);
  if (!slug.success) notFound();
  const product = await productForStaff(actor, slug.data);
  if (!product) notFound();
  return <>
    <p className="eyebrow">Private product preview</p>
    <Link className="text-link admin-back" href={`/admin/products/${product.slug}`}>Back to editing</Link>
    <ProductDetail product={product} preview />
  </>;
}
