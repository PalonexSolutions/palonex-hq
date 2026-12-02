import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro } from "@/components/site";
import { kinds } from "@/features/connect/schema";

export const metadata: Metadata = {
  title:"PaLoNex Connect",description:"Explore collaboration opportunities and submit a proposal to PaLoNex.",
  alternates:{canonical:"/connect"},
};
export default function Connect() {
  return <div className="shell content-page connect-workspace">
    <PageIntro label="Collaboration and partnerships" title="PaLoNex Connect">
      Propose a collaboration as an individual or on behalf of an organization. Use your verified PaLoNex account to submit a proposal and follow the conversation.
    </PageIntro>
    <div className="admin-actions">
      <Link className="button primary" href="/connect/opportunities">Browse opportunities</Link>
      <Link className="button" href="/connect/requests/new">Start a proposal</Link>
      <Link className="text-link" href="/connect/dashboard">My requests</Link>
    </div>
    <section className="card admin-section"><h2>Ways to collaborate</h2>
      <ul className="admin-actions">{kinds.filter(kind=>kind!=="other").map(kind=><li key={kind}>{kind}</li>)}</ul>
      <p>Describe the problem, your objectives, and how you would like to work with PaLoNex. Review any eligibility rules for a listed opportunity before applying.</p>
    </section>
    <Link className="text-link" href="/contact?category=collaboration">Contact us about Connect</Link>
  </div>;
}
