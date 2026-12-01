import type { Metadata } from "next";
import Link from "next/link";
import { PageIntro } from "@/components/site";

export const metadata: Metadata = {
  title: "Learning and opportunities",
  description: "Explore InternHub recruitment and plans for the PaLoNex Connect developer community.",
  alternates: { canonical: "/opportunities" },
};

export default function Opportunities() {
  return <div className="shell content-page">
    <PageIntro label="LEARNING AND COMMUNITY" title="Opportunities to learn and build">Find internship opportunities through InternHub and explore plans for the PaLoNex developer community.</PageIntro>
    <section className="section" id="internhub"><h2>InternHub</h2><p className="lede">Browse open internships, complete a candidate profile and track applications through InternHub.</p><Link className="text-link" href="/internhub">Explore InternHub</Link></section>
    <section className="section" id="connect"><h2>Connect</h2><p className="lede">A planned developer community for project showcases, technical discussions, coding challenges and hackathons.</p><Link className="text-link" href="/connect">Explore PaLoNex Connect</Link></section>
  </div>;
}
