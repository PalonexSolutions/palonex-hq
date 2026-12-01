import type { Metadata } from "next";
import Link from "next/link";
import { StorySection } from "@/components/company-story";
import { PageIntro } from "@/components/site";

const description = "Explore the planned research directions and prototyping approach of PaLoLabs, the PaLoNex research and innovation division.";

export const metadata: Metadata = {
  title: "PaLoLabs",
  description,
  alternates: { canonical: "/labs" },
  openGraph: { title: "PaLoLabs | Research and Innovation", description, url: "/labs", siteName: "PaLoNex", type: "website" },
};

export default function Labs() {
  return (
    <div className="shell content-page company-story">
      <PageIntro label="Research and innovation" title="PaLoLabs">
        PaLoLabs is the research and innovation division of PaLoNex. Its planned work focuses on testing ideas in applied AI, accessibility and software engineering before considering them for product development.
      </PageIntro>

      <StorySection title="Planned exploration">
        <dl>
          <dt>Applied AI and machine learning</dt>
          <dd>Explore how models could support specific tasks and how to assess their usefulness and limitations.</dd>
          <dt>Accessibility</dt>
          <dd>Investigate technology that could support visual assistance and communication.</dd>
          <dt>Software engineering and emerging technology</dt>
          <dd>Examine new tools and techniques against practical needs such as reliability, usability and maintainability.</dd>
        </dl>
      </StorySection>

      <StorySection title="Experimentation and prototyping">
        <p>The proposed approach starts with a defined problem and a testable question.</p>
        <ol>
          <li><strong>Define the outcome.</strong> Describe the task, who it serves and what improvement would look like.</li>
          <li><strong>Build a focused prototype.</strong> Scope the experiment to the assumptions that matter most.</li>
          <li><strong>Evaluate the result.</strong> Review what worked, where it failed and whether further development is justified.</li>
        </ol>
      </StorySection>

      <StorySection title="How research informs products">
        <p>A promising prototype could inform a feature or a new product. Moving it into the PaLoNex ecosystem would require further assessment of reliability, accessibility and how it serves the people using it.</p>
        <p>PaLoLabs has yet to publish research or experimental results.</p>
        <p><Link className="text-link" href="/about">About PaLoNex <span aria-hidden="true">→</span></Link></p>
      </StorySection>
    </div>
  );
}
