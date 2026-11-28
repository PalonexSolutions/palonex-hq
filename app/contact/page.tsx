import type { Metadata } from "next";
import { PageIntro } from "@/components/site";
import { categories } from "@/features/enquiries/constants";
import { EnquiryForm } from "@/features/enquiries/form";

export const metadata: Metadata = {
  title: "Contact",
  description: "Contact Palonex Solutions Private Limited about products, partnerships, technical collaboration or career interests.",
  alternates: { canonical: "/contact" },
};

export default async function Contact({ searchParams }: {
  searchParams: Promise<{ category?: string | string[] }>;
}) {
  const { category } = await searchParams;
  const defaultCategory = typeof category === "string" && Object.hasOwn(categories, category)
    ? category as keyof typeof categories
    : undefined;

  return (
    <div className="shell content-page">
      <PageIntro label="Contact" title="Get in touch with PaLoNex">
        Contact Palonex Solutions Private Limited about a product, a partnership, technical collaboration or learning opportunities.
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
        <EnquiryForm key={defaultCategory ?? ""} defaultCategory={defaultCategory} headingLevel={2} />
      </div>
    </div>
  );
}
