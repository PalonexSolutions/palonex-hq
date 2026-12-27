import { Accessibility, Apple, ArrowLeft, ArrowRight, CalendarDays, Eye, GraduationCap, House, Pill } from "lucide-react";
import Link from "next/link";
import { productPath } from "@/features/ecosystem";
import { destinationURL, productStatusLabels, type Product } from "@/features/products/schema";

const icons = { rings: Apple, blocks: House, grid: Pill, steps: GraduationCap, lens: Eye, calendar: CalendarDays, waves: Accessibility };

function ProductStatus({ product }: { product: Product }) {
  return <span className="status">{productStatusLabels[product.status]}</span>;
}

function ProductArtwork({ product: { motif } }: { product: Product }) {
  const Icon = icons[motif];
  return (
    <div className="product-art" data-motif={motif} aria-hidden="true">
      <span className="product-art-lines" />
      <span className="product-art-icon"><Icon strokeWidth={1.15} /></span>
    </div>
  );
}

export function ProductCard({ product, compact = false, sectioned = false }: { product: Product; compact?: boolean; sectioned?: boolean }) {
  const Heading = compact || sectioned ? "h3" : "h2";

  return (
    <article className="product-card card">
      <ProductArtwork product={product} />
      <div className="product-card-body">
        <div className="product-card-meta"><span>{product.category_name}</span><ProductStatus product={product} /></div>
        <Heading>{product.name}</Heading>
        <p>{product.description}</p>
        {!compact && <p className="product-audience"><strong>Who it’s for</strong>{product.audience}</p>}
        <Link className="text-link product-card-link" href={productPath(product.slug)}>
          Explore {product.name} <ArrowRight size={16} aria-hidden />
        </Link>
      </div>
    </article>
  );
}

export function ProductHero({ product }: { product: Product }) {
  return (
    <header className="product-hero" data-layout={product.use_cases_first ? "reverse" : "standard"}>
      <div>
        <Link className="text-link product-back" href="/products"><ArrowLeft size={16} aria-hidden /> All products</Link>
        <div className="product-card-meta"><span>{product.category_name}</span><ProductStatus product={product} /></div>
        <h1>{product.name}</h1>
        <p className="product-headline">{product.headline}</p>
        <p className="lede">{product.description}</p>
      </div>
      <ProductArtwork product={product} />
    </header>
  );
}

export function ProductFeatureSection({ title, items }: {
  title: string;
  items: Product["capabilities"];
}) {
  return (
    <section className="product-section">
      <h2>{title}</h2>
      <ul className="product-feature-list">
        {items.map((item) => (
          <li className="card" key={item.title}><h3>{item.title}</h3><p>{item.text}</p></li>
        ))}
      </ul>
    </section>
  );
}

export function ProductNavigation({ next }: { next?: Product }) {
  return (
    <nav className="product-navigation" aria-label="Explore more products">
      <Link className="text-link" href="/products"><ArrowLeft size={16} aria-hidden /> All products</Link>
      {next && <Link className="text-link" href={productPath(next.slug)}>Next {next.status === "concept" ? "concept" : "product"}: {next.name} <ArrowRight size={16} aria-hidden /></Link>}
    </nav>
  );
}

export function ProductCallToAction({ product }: { product: Product }) {
  const app = ["available", "beta"].includes(product.status) && destinationURL.safeParse(product.application_url).data;
  const website = product.status !== "discontinued" && destinationURL.safeParse(product.website_url).data;
  return <div className="product-actions">
    {app && <a className="button primary" href={app} rel="external">{product.status === "beta" ? "Open beta" : "Open application"} <ArrowRight size={16} aria-hidden /></a>}
    {website && website !== app && <a className="button" href={website} rel="external">Product website</a>}
    {!app && (product.status === "available" || product.status === "beta") && <p className="lede">An application link is currently unavailable.</p>}
    <Link className={app ? "button" : "button primary"} href={`/contact?category=product&product=${product.slug}`}>
      Ask about {product.name} <ArrowRight size={16} aria-hidden />
    </Link>
    <Link className="text-link" href="/products">Explore the portfolio <ArrowRight size={16} aria-hidden /></Link>
  </div>;
}
