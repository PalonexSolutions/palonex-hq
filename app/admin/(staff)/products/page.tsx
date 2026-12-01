import Link from "next/link";
import { ProductCategoryEditor } from "@/features/products/editor";
import { productPage } from "@/features/products/access";
import { productStatusLabels } from "@/features/products/schema";
import { productCategories, productsForStaff } from "@/lib/server/products";

export default async function ProductManagement() {
  const actor = await productPage();
  const list = await productsForStaff(actor);
  const categories = actor.role === "publisher" ? await productCategories() : [];
  return <>
    <h1>Product management</h1>
    <div className="admin-actions"><Link className="button primary" href="/admin/products/new">New product</Link></div>
    <section className="card admin-section">
      <h2>{actor.role === "publisher" ? "Catalog" : "Private products"}</h2>
      {list.length ? <ul className="admin-rows">{list.map(product => <li key={product.slug}>
        <Link className="text-link" href={`/admin/products/${product.slug}`}>{product.name}</Link>
        <span>{productStatusLabels[product.status]} · {product.published ? "Public" : "Private"}</span>
      </li>)}</ul> : <p>No products available to edit.</p>}
    </section>
    {actor.role === "publisher" && <section className="card admin-section">
      <h2>Manage categories</h2>
      <p>Enter an existing slug to rename its category.</p>
      <ul className="admin-rows">{categories.map(category => <li key={category.slug}>{category.name} <code>{category.slug}</code></li>)}</ul>
      <ProductCategoryEditor />
    </section>}
  </>;
}
