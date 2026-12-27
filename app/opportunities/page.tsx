import { publicMetadata } from "@/lib/public-metadata";
import { StorySection } from "@/components/company-story";
import Link from "next/link";
import { PageIntro } from "@/components/site";

export const metadata = publicMetadata(
  "/opportunities", "Learning and opportunities",
  "Explore internships through InternHub and propose research or technology partnerships through PaLoNex Connect.",
);

export default function Opportunities() {
  return <div className="shell content-page">
    <PageIntro label="Learning and community" title="Opportunities to learn and build">Find internship opportunities through InternHub and propose a collaboration through PaLoNex Connect.</PageIntro>
    <div id="internhub">
      <StorySection title="InternHub">
        <p>Looking for practical experience? Check current listings and eligibility before creating a candidate profile. You can track applications in InternHub.</p>
        <p><Link className="text-link" href="/internhub">Explore InternHub →</Link></p>
      </StorySection>
    </div>
    <div id="connect">
      <StorySection title="Connect">
        <p>Have a research question, technology project or partnership in mind? Outline the problem and what each team could contribute.</p>
        <p><Link className="text-link" href="/connect">Explore PaLoNex Connect →</Link></p>
      </StorySection>
    </div>
    <StorySection title="Unsure where to start?">
      <p><Link className="text-link" href="/contact">Send a general enquiry →</Link></p>
    </StorySection>
  </div>;
}
