import type { Metadata } from "next";
import Link from "next/link";
import { StorySection } from "@/components/company-story";
import { PageIntro } from "@/components/site";

const description = "Learn how Palonex Solutions Private Limited approaches technology, product development and practical engineering.";

export const metadata: Metadata = {
  title: "About PaLoNex",
  description,
  alternates: { canonical: "/about" },
  openGraph: { title: "About PaLoNex", description, url: "/about", siteName: "PaLoNex", type: "website" },
};

export default function About() {
  return (
    <div className="shell content-page company-story">
      <PageIntro label="About PaLoNex" title="Palonex Solutions Private Limited">
        PaLoNex is a technology and AI-focused product company. Our ecosystem brings together software tools, learning opportunities and research for students, developers, innovators and professionals.
      </PageIntro>

      <StorySection title="Mission and vision">
        <dl>
          <dt>Our mission</dt>
          <dd>Help people learn, experiment and solve real problems with technology.</dd>
          <dt>Our vision</dt>
          <dd>Make technology more useful and accessible through practical products and learning opportunities.</dd>
        </dl>
      </StorySection>

      <StorySection title="How we approach engineering">
        <dl>
          <dt>Start with a practical need</dt>
          <dd>Identify the task someone needs to accomplish and what makes it difficult today. Use that understanding to decide what to build.</dd>
          <dt>Make it accessible</dt>
          <dd>Favor clear interfaces and tools that give people room to learn and experiment.</dd>
          <dt>Give AI a specific job</dt>
          <dd>Use AI where it can help someone accomplish a defined task and where the result can be evaluated.</dd>
        </dl>
      </StorySection>

      <StorySection title="Products and research">
        <p>Our product ecosystem includes engineering tools and introductions to products and initiatives at different stages of development. PaLoLabs is the research and innovation division, where we plan to explore ideas that could inform future products.</p>
        <p><Link className="text-link" href="/labs">Explore PaLoLabs <span aria-hidden="true">→</span></Link></p>
        <p><Link className="text-link" href="/products">Browse the product ecosystem <span aria-hidden="true">→</span></Link></p>
      </StorySection>
    </div>
  );
}
