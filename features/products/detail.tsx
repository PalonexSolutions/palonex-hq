import { ProductCallToAction, ProductFeatureSection, ProductHero, ProductNavigation } from "@/components/products";
import type { Product } from "./schema";

export function ProductDetail({ product, next, preview = false }: { product: Product; next?: Product; preview?: boolean }) {
  // Earlier stages have concept copy. Beta and beyond require publisher-reviewed content.
  const proposed = ["concept", "research", "development"].includes(product.status);
  const historical = product.status === "discontinued";
  const capabilities = { title: proposed ? "Proposed capabilities" : historical ? "Previously documented capabilities" : "Capabilities", items: product.capabilities };
  const useCases = { title: "Example use cases", items: product.use_cases };
  const sections = product.use_cases_first ? [useCases, capabilities] : [capabilities, useCases];
  return <div className={preview ? "product-detail" : "shell content-page product-detail"}>
    <ProductHero product={product} />
    <div className="product-story">
      <section><h2>The problem</h2><p>{product.problem}</p></section>
      <section><h2>{proposed ? "The proposed solution" : "Product approach"}</h2><p>{product.solution}</p></section>
      <section><h2>Who it’s for</h2><p>{product.audience}</p></section>
    </div>
    {sections.map(section => <ProductFeatureSection key={section.title} {...section} />)}
    <section className="product-direction card">
      <div><h2>{proposed ? "Future development" : "Product direction"}</h2><p>{product.direction}</p></div>
      {!preview && <ProductCallToAction product={product} />}
    </section>
    {!preview && <ProductNavigation next={next} />}
  </div>;
}
