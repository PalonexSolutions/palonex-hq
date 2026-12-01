import Link from "next/link";
import { notFound } from "next/navigation";
import { dateTime } from "@/features/admin/view";
import { productPage } from "@/features/products/access";
import { ProductEditor } from "@/features/products/editor";
import { productSlug, productStatusLabels } from "@/features/products/schema";
import { approvedDestinations, productActivity, productCategories, productForStaff } from "@/lib/server/products";

export default async function ManageProduct({ params }: PageProps<"/admin/products/[slug]">) {
  const actor = await productPage();
  const slug = productSlug.safeParse((await params).slug);
  if (!slug.success) notFound();
  const product = await productForStaff(actor, slug.data);
  if (!product) notFound();
  const [categories, destinations, activity] = await Promise.all([
    productCategories(), actor.role === "publisher" ? approvedDestinations(product.slug) : [], productActivity(product.slug),
  ]);
  return <>
    <Link className="text-link admin-back" href="/admin/products">Back to product management</Link>
    <h1>Edit {product.name}</h1>
    <p className="lede">{productStatusLabels[product.status]} · {product.published ? "Public" : "Private"}</p>
    <div className="admin-actions"><Link className="button" href={`/admin/products/${product.slug}/preview`}>Preview saved page</Link></div>
    <ProductEditor product={product} role={actor.role} categories={categories} destinations={destinations} />
    <section className="card admin-section">
      <h2>Recent product activity</h2>
      {activity.length ? <ul className="admin-rows">{activity.map(entry => <li key={entry.id}>
        <span>{entry.action.replaceAll("_", " ")}</span><span>{dateTime(entry.created_at)}</span>
      </li>)}</ul> : <p>No staff changes recorded yet.</p>}
    </section>
  </>;
}
