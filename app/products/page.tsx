import { publicMetadata } from "@/lib/public-metadata";
import Link from "next/link";
import { ProductCard } from "@/components/products";
import { PageIntro } from "@/components/site";
import { publicProducts } from "@/lib/server/products";
import { productSlug, productStatusLabels, productStatuses } from "@/features/products/schema";

export const dynamic = "force-dynamic";
export const metadata = publicMetadata(
  "/products", "Product ecosystem",
  "Browse PaLoNex products by audience, category and stage. See which ideas are concepts and how to contact the team.",
);

export default async function Products({ searchParams }: PageProps<"/products">) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const category = productSlug.safeParse(params.category).data ?? "";
  const status = productStatuses.find(item => item === params.status) ?? "";
  const products = await publicProducts();
  const categories = [...new Map(products.map(product => [product.category, product.category_name]))];
  const filtered = Boolean(q || category || status);
  const matches = products.filter(product => (!category || product.category === category)
    && (!status || product.status === status)
    && `${product.name} ${product.audience} ${product.description} ${product.category_name}`.toLowerCase().includes(q.toLowerCase()));
  const featured = filtered ? [] : matches.filter(product => product.featured);
  const results = featured.length ? matches.filter(product => !product.featured) : matches;
  const concepts = products.length > 0 && products.every(product => product.status === "concept");
  return <div className="shell content-page">
    <PageIntro label="PaLoNex portfolio" title={concepts ? "AI product concepts" : "Product ecosystem"}>
      {concepts ? "These ideas for the planned PaLoNex AI SuperApp are still concepts. Explore who each idea could help and what it might do."
        : "Explore PaLoNex products by focus area and see where each stands, from early research through availability."}
    </PageIntro>
    <form className="product-filters card" action="/products" aria-label="Filter products">
      <label>Search products<input type="search" name="q" placeholder="Name, audience or topic" maxLength={100} defaultValue={q} /></label>
      <label>Category<select name="category" defaultValue={category}><option value="">All categories</option>
        {categories.map(([slug, name]) => <option key={slug} value={slug}>{name}</option>)}</select></label>
      <label>Availability<select name="status" defaultValue={status}><option value="">All stages</option>
        {productStatuses.map(value => <option key={value} value={value}>{productStatusLabels[value]}</option>)}</select></label>
      <div className="product-actions"><button className="button primary">Apply filters</button>
        {filtered && <Link className="text-link" href="/products">Clear filters</Link>}</div>
    </form>
    <p className="product-count" role="status">
      {filtered ? `${matches.length} of ${products.length} products match your filters`
        : `${products.length} ${products.length === 1 ? "product" : "products"} in the portfolio`}
    </p>
    {featured.length > 0 && <section className="product-portfolio-section product-featured-section">
      <h2>{concepts ? "Featured concepts" : "Featured products"}</h2>
      <div className="card-grid three product-directory">{featured.map(product => <ProductCard key={product.slug} product={product} sectioned />)}</div>
    </section>}
    {(results.length > 0 || !featured.length) && <section className="product-portfolio-section">
      <h2>{filtered ? "Search results" : featured.length ? "More from the portfolio" : "Portfolio"}</h2>
      {results.length ? <div className="card-grid three product-directory">
        {results.map(product => <ProductCard key={product.slug} product={product} sectioned />)}
      </div> : <p className="lede">{filtered ? "No products match these filters." : "No products are published yet."}</p>}
    </section>}
  </div>;
}
