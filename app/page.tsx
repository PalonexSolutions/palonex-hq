import { publicMetadata } from "@/lib/public-metadata";
import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, BookOpen, Blocks, BrainCircuit, Braces, FlaskConical, GraduationCap, Network, Terminal } from "lucide-react";
import { EnquiryForm } from "@/features/enquiries/form";
import { BrandWordmark } from "@/components/site";
import { ProductCard } from "@/components/products";
import { featuredProducts } from "@/lib/server/products";

export const dynamic = "force-dynamic";
import "./home.css";

export const metadata = publicMetadata(
  "/", "AI products and engineering tools",
  "Explore PaLoNex AI concepts, use browser-based engineering tools and find ways to learn or collaborate with our team.",
);

const pillars = [
  { name: "PaLoNex HQ", description: "Meet the company and see how we choose problems to solve.", icon: Blocks, href: "/about" },
  { name: "AI SuperApp", description: "Discover the concepts behind our planned AI platform.", icon: BrainCircuit, href: "/products" },
  { name: "InternHub", description: "Browse open internships and manage your applications.", icon: GraduationCap, href: "/internhub" },
  { name: "Connect", description: "Propose a collaboration and track it with PaLoNex.", icon: Network, href: "/connect" },
];

export default async function Home() {
  const products = await featuredProducts();
  return (
    <>
      <section className="home-hero">
        <div className="shell home-hero-inner">
          <div className="home-hero-copy">
            <p className="eyebrow">Palonex Solutions Private Limited</p>
            <h1>Building with AI.{" "}<span>Tools for everyday work.</span></h1>
            <p className="lede">At PaLoNex, we build browser tools for developers and explore how AI could help people learn, communicate and make everyday decisions.</p>
            <div className="actions">
              <Link href="#ecosystem" className="button primary">Explore the ecosystem <ArrowDown size={17} aria-hidden /></Link>
              <Link href="/tools" className="button">Open engineering tools <ArrowRight size={17} aria-hidden /></Link>
            </div>
          </div>
          <div className="home-hero-brand" aria-hidden="true">
            <Image className="home-hero-mark" src="/brand/palonex-logo.png" alt=""
              width={806} height={993} loading="eager" unoptimized />
            <BrandWordmark decorative eager />
          </div>
        </div>
      </section>

      <section className="section ecosystem" id="ecosystem">
        <div className="shell">
          <p className="eyebrow">The PaLoNex ecosystem</p>
          <h2>Four ways to build with PaLoNex</h2>
          <div className="ecosystem-grid">
            {pillars.map(({ name, description, icon: Icon, href }) => (
              <Link key={name} href={href} className="ecosystem-link">
                <span className="ecosystem-icon"><Icon size={22} aria-hidden /></span>
                <h3>{name}<ArrowRight size={17} aria-hidden /></h3>
                <p>{description}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="section shell">
        <div className="section-heading">
          <div><p className="eyebrow">AI products</p><h2>Inside the product portfolio</h2></div>
          <Link href="/products" className="text-link">Explore all products <ArrowRight size={17} aria-hidden /></Link>
        </div>
        {products.length === 0 && <p className="lede">Visit the directory to browse the full catalog.</p>}
        <div className="card-grid three">
          {products.map((product) => (
            <ProductCard key={product.slug} product={product} compact />
          ))}
        </div>
      </section>

      <section className="section home-work">
        <div className="shell home-work-grid">
          <article className="home-labs">
            <p className="eyebrow"><FlaskConical size={17} aria-hidden /> Research and innovation</p>
            <h2>PaLoLabs</h2>
            <p className="lede">How could software help someone navigate a visual task or communicate across barriers? See how we plan to test ideas in accessible technology and applied AI.</p>
            <Link className="text-link" href="/labs">Explore PaLoLabs <ArrowRight size={17} aria-hidden /></Link>
          </article>
          <div>
            <article className="home-work-row">
              <Terminal size={23} aria-hidden />
              <div><h3>Engineering tools</h3><p>Format JSON, convert CSV and compare text directly in your browser.</p>
                <Link className="text-link" href="/tools">Browse the tools <ArrowRight size={16} aria-hidden /></Link>
                <Link className="text-link" href="/tools/json"><Braces size={16} aria-hidden /> Open JSON formatter</Link>
              </div>
            </article>
            <article className="home-work-row">
              <BookOpen size={23} aria-hidden />
              <div><h3>Insights</h3><p>Find engineering notes, research topics and company updates.</p>
                <Link className="text-link" href="/insights">Browse insights <ArrowRight size={16} aria-hidden /></Link>
              </div>
            </article>
            <article className="home-work-row">
              <GraduationCap size={23} aria-hidden />
              <div><h3>Learning and opportunity</h3><p>Explore internships and collaboration opportunities.</p>
                <Link className="text-link" href="/opportunities">Explore opportunities <ArrowRight size={16} aria-hidden /></Link>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section className="section closing" id="contact">
        <div className="shell closing-inner">
          <div>
            <p className="eyebrow">Contact PaLoNex</p>
            <h2>What are you working on?</h2>
            <p className="lede">Tell us about a problem you’d like to solve, a product you’re curious about or a project we could explore together.</p>
            <Link className="text-link" href="/about">About the company <ArrowRight size={16} aria-hidden /></Link>
          </div>
          <EnquiryForm />
        </div>
      </section>
    </>
  );
}
