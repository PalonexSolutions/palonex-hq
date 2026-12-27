import { NavigationLink } from "./navigation-link";
import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { AccountNavigation } from "@/features/identity/navigation";
import { ThemeToggle } from "@/components/theme-toggle";

const navigation = [
  ["About", "/about"], ["Products", "/products"], ["PaLoLabs", "/labs"], ["Insights", "/insights"],
  ["Opportunities", "/opportunities"], ["Tools", "/tools"],
] as const;

function Brand() {
  return (
    <Link href="/" className="brand" aria-label="PaLoNex home">
      <Image src="/brand/palonex-logo.png" alt="" width={806} height={993} loading="eager" unoptimized />
    </Link>
  );
}

export function BrandWordmark({ decorative = false, eager = false }: { decorative?: boolean; eager?: boolean }) {
  return (
    <span className="brand-wordmark">
      <Image src="/brand/palonex-name-slogan.png" alt={decorative ? "" : "PaLoNex"}
        width={602} height={227} loading={eager ? "eager" : "lazy"} unoptimized />
    </span>
  );
}

// Only one placement is displayed. Keep tab order aligned with each header layout.
function MainNavigation({ placement }: { placement: "desktop" | "compact" }) {
  return (
    <nav className={`main-navigation main-navigation-${placement}`} aria-label="Main navigation">
      {navigation.map(([label, href]) => <NavigationLink key={href} href={href}>{label}</NavigationLink>)}
      {placement === "compact" && <NavigationLink className="mobile-contact" href="/contact">Get in touch</NavigationLink>}
    </nav>
  );
}

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="shell header-inner">
        <Brand />
        <MainNavigation placement="desktop" />
        <div className="header-controls">
          <AccountNavigation />
          <ThemeToggle />
          <NavigationLink className="button header-action" href="/contact">Get in touch <ArrowRight size={15} aria-hidden /></NavigationLink>
        </div>
        <MainNavigation placement="compact" />
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="shell footer-inner">
        <div>
          <Link href="/" className="brand-lockup" aria-label="PaLoNex home from footer">
            <BrandWordmark />
          </Link>
        </div>
        <nav className="footer-navigation" aria-label="Footer navigation">
          <div>
            <strong>Company</strong>
            <Link href="/about">About PaLoNex</Link>
            <Link href="/labs">PaLoLabs</Link>
            <Link href="/insights">Insights</Link>
            <Link href="/contact">Business enquiries</Link>
          </div>
          <div>
            <strong>Explore</strong>
            <Link href="/products">AI products</Link>
            <Link href="/tools">Engineering tools</Link>
            <Link href="/opportunities">Learning and community</Link>
            <Link href="/internhub">InternHub internships</Link>
            <Link href="/connect">Connect partnerships</Link>
          </div>
        </nav>
      </div>
      <div className="shell footer-bottom">
        <p>Palonex Solutions Private Limited</p>
        <nav aria-label="Legal"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></nav>
      </div>
    </footer>
  );
}

export function PageIntro({ label, title, children }: { label: string; title: string; children: ReactNode }) {
  return <header className="page-intro"><p className="eyebrow">{label}</p><h1>{title}</h1><p className="lede">{children}</p></header>;
}
