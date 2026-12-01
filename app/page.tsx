import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, Blocks, BrainCircuit, Braces, FlaskConical, GraduationCap, Network, Terminal } from "lucide-react";
import { EnquiryForm } from "@/features/enquiries/form";
import { BrandWordmark } from "@/components/site";
import { ProductCard } from "@/components/products";
import { featuredProducts } from "@/lib/server/products";

export const dynamic = "force-dynamic";
import "./home.css";

export const metadata: Metadata = { alternates: { canonical: "/" }, openGraph: { url: "/" } };

const pillars = [
  { name: "PaLoNex HQ", description: "Our company platform for products, research and engineering tools.", icon: Blocks, href: "/about" },
  { name: "AI SuperApp", description: "Explore AI product ideas and their current availability.", icon: BrainCircuit, href: "/products" },
  { name: "InternHub", description: "A planned platform for project-based learning and internships.", icon: GraduationCap, href: "/internhub" },
  { name: "Connect", description: "A planned community for developers to share projects and collaborate.", icon: Network, href: "/connect" },
];

export default async function Home() {
  const products = await featuredProducts();
  return (
    <>
      <section className="home-hero">
        <div className="shell home-hero-inner">
          <div className="home-hero-copy">
            <p className="eyebrow">Palonex Solutions Private Limited</p>
            <h1>Building with AI.{" "}<span>Engineering for people.</span></h1>
            <p className="lede">PaLoNex is a technology company developing AI product concepts, browser-based engineering tools, and practical learning opportunities.</p>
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
          <div><p className="eyebrow">AI products</p><h2>AI for everyday needs</h2></div>
          <Link href="/products" className="text-link">Explore all products <ArrowRight size={17} aria-hidden /></Link>
        </div>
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
            <p className="lede">Explore our research direction in applied AI, accessible technology, and practical engineering.</p>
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
              <GraduationCap size={23} aria-hidden />
              <div><h3>Learning and opportunity</h3><p>See how we’re planning practical projects, internships and a community for developers.</p>
                <Link className="text-link" href="/opportunities">Explore opportunities <ArrowRight size={16} aria-hidden /></Link>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section className="section closing" id="contact">
        <div className="shell closing-inner">
          <div><p className="eyebrow">Vision and mission</p><h2>Make technology more useful and accessible.</h2><p className="lede">Our mission is to create practical technology products and learning opportunities for students, developers, innovators and professionals.</p><Link className="text-link" href="/about">About the company <ArrowRight size={16} aria-hidden /></Link></div>
          <EnquiryForm />
        </div>
      </section>
    </>
  );
}
