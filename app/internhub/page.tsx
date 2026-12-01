import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro } from "@/components/site";

export const metadata: Metadata = {
  title:"InternHub",description:"Discover PaLoNex internship opportunities and manage your applications.",
  alternates:{canonical:"/internhub"},
};
export default function InternHub() {
  return <div className="shell content-page internhub-workspace">
    <PageIntro label="PaLoNex recruitment" title="PaLoNex InternHub">
      Find open internships, describe what you’ve learned and built, and track your applications in one place.
    </PageIntro>
    <div className="admin-actions">
      <Link className="button primary" href="/internhub/opportunities">Browse opportunities</Link>
      <Link className="button" href="/internhub/dashboard">Candidate dashboard</Link>
      <Link className="text-link" href="/register">Create a PaLoNex account</Link>
    </div>
    <section className="section">
      <h2>How to apply</h2>
      <ol className="internhub-steps">
        <li>Check the role, eligibility requirements and application deadline.</li>
        <li>Verify your PaLoNex account and complete your candidate profile.</li>
        <li>Submit an application and check your dashboard for updates or interview invitations.</li>
      </ol>
      <Link className="text-link" href="/contact?category=careers">Contact us about InternHub</Link>
    </section>
  </div>;
}
