import { publicMetadata } from "@/lib/public-metadata";
import { productSlug } from "@/features/products/schema";
import { publicProduct } from "@/lib/server/products";
import { PageIntro } from "@/components/site";
import { categories } from "@/features/enquiries/constants";
import { EnquiryForm } from "@/features/enquiries/form";

export const metadata = publicMetadata(
  "/contact", "Contact",
  "Contact PaLoNex about a product, partnership, technical collaboration or career interest.",
);

export default async function Contact({ searchParams }: {
  searchParams: Promise<{ category?: string | string[]; product?: string | string[] }>;
}) {
  const { category, product } = await searchParams;
  const defaultCategory = typeof category === "string" && Object.hasOwn(categories, category)
    ? category as keyof typeof categories
    : undefined;

  const slug = defaultCategory === "product" && productSlug.safeParse(product).data;
  // Product context is optional. Submission errors belong to the enquiry API.
  const topic = slug ? await publicProduct(slug).catch(() => {
    console.warn(JSON.stringify({ event: "contact.product_lookup_failed" }));
    return undefined;
  }) : undefined;

  return (
    <div className="shell content-page">
      <PageIntro label="Contact" title="Get in touch with PaLoNex">
        {topic ? `What would you like to know about ${topic.name}? You can edit the subject below.`
          : "Ask about a product, propose a partnership or tell us what you’d like to learn."}
      </PageIntro>
      <div className="contact-layout">
        <aside className="contact-guide" aria-labelledby="contact-guide-heading">
          <h2 id="contact-guide-heading">Help us understand your enquiry</h2>
          <dl>
            <dt>Products and partnerships</dt>
            <dd>Tell us what you are interested in and what you would like to achieve.</dd>
            <dt>Technical collaboration</dt>
            <dd>Share what you are building and how you would like to work together.</dd>
            <dt>Internships and careers</dt>
            <dd>Tell us what you would like to learn or contribute.</dd>
          </dl>
          <p>Keep the reference shown after submission for any follow-up. Leave sensitive information out of your message.</p>
        </aside>
        <EnquiryForm key={topic ? `product:${topic.slug}` : defaultCategory} productName={topic?.name} defaultCategory={defaultCategory} headingLevel={2} />
      </div>
    </div>
  );
}
