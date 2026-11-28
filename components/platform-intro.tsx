import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PageIntro } from "@/components/site";

export function PlatformIntro({ name, description, purpose, topics, enquiryHref, enquiryLabel, interest }: {
  name: string;
  description: string;
  purpose: string;
  topics: readonly { title: string; description: string }[];
  enquiryHref: string;
  enquiryLabel: string;
  interest: string;
}) {
  return (
    <div className="shell content-page">
      <PageIntro label="Planned PaLoNex platform" title={name}>{description}</PageIntro>
      <section className="platform-layout" aria-labelledby="platform-purpose">
        <div>
          <h2 id="platform-purpose">What we’re planning</h2>
          <p className="lede">{purpose}</p>
        </div>
        <dl className="platform-topics">
          {topics.map(topic => (
            <div key={topic.title}><dt>{topic.title}</dt><dd>{topic.description}</dd></div>
          ))}
        </dl>
      </section>
      <section className="platform-interest" aria-labelledby="platform-interest">
        <div>
          <h2 id="platform-interest">Express interest</h2>
          <p>{interest}</p>
        </div>
        <Link className="button primary" href={enquiryHref}>{enquiryLabel} <ArrowRight size={17} aria-hidden /></Link>
      </section>
    </div>
  );
}
