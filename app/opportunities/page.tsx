import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro } from "@/components/site";

export const metadata: Metadata = {
  title: "Learning and opportunities",
  description: "Explore InternHub recruitment and PaLoNex Connect collaboration.",
  alternates: { canonical: "/opportunities" },
};

export default function Opportunities() {
  return <div className="shell content-page">
    <PageIntro label="LEARNING AND COMMUNITY" title="Opportunities to learn and build">Find internship opportunities through InternHub and propose a collaboration through PaLoNex Connect.</PageIntro>
    <section className="section" id="internhub"><h2>InternHub</h2><p className="lede">Browse open internships, complete a candidate profile and track applications through InternHub.</p><Link className="text-link" href="/internhub">Explore InternHub</Link></section>
    <section className="section" id="connect"><h2>Connect</h2><p className="lede">A portal for technology partnerships, research collaboration and business proposals.</p><Link className="text-link" href="/connect">Explore PaLoNex Connect</Link></section>
  </div>;
}
