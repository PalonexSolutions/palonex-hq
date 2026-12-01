import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { PageIntro } from "@/components/site";
import { ArticleMarkdown } from "@/features/insights/markdown";
import { InsightCover } from "@/features/insights/cover";
import { dateLabel, insightsOrigin } from "@/features/insights/public";
import { slug as validSlug } from "@/features/insights/schema";
import { listInsights, publicInsight } from "@/lib/server/insights";

export const dynamic = "force-dynamic";
const getArticle = cache(async (slug: string) => {
  const article = validSlug.safeParse(slug).success ? await publicInsight(slug) : undefined;
  if (!article) notFound();
  return article;
});

export async function generateMetadata({ params }: PageProps<"/insights/[slug]">): Promise<Metadata> {
  const article = await getArticle((await params).slug);
  const url = `/insights/${article.slug}`;
  return {
    title: article.title, description: article.excerpt, alternates: { canonical: url },
    openGraph: {
      type: "article", title: article.title, description: article.excerpt, url, siteName: "PaLoNex",
      publishedTime: article.publication_at.toISOString(), modifiedTime: article.updated_at.toISOString(),
      images: article.cover ? [{ url: article.cover, alt: article.cover_alt }] : undefined,
    },
  };
}

export default async function ArticlePage({ params }: PageProps<"/insights/[slug]">) {
  const article = await getArticle((await params).slug);
  const related = await listInsights({ q: "", page: 1, category: article.category });
  const readingTime = Math.max(1, Math.ceil(article.body.trim().split(/\s+/).length / 220));
  const url = `${insightsOrigin}/insights/${article.slug}`;
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org", "@type": "Article", headline: article.title, description: article.excerpt,
    author: { "@type": "Person", name: article.author },
    publisher: { "@type": "Organization", name: "Palonex Solutions Private Limited" },
    datePublished: article.publication_at.toISOString(), dateModified: article.updated_at.toISOString(),
    mainEntityOfPage: url, image: article.cover ? new URL(article.cover, insightsOrigin).href : undefined,
  }).replace(/</g, "\\u003c");
  const otherArticles = related.articles.filter(item => item.id !== article.id).slice(0, 3);
  return <article className="shell content-page insights-page insight-reader">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
    <header>
      <PageIntro label={article.category_name} title={article.title}>{article.excerpt}</PageIntro>
      <div className="insight-meta">
        <span>{article.author}</span>
        <span>Published <time dateTime={article.publication_at.toISOString()}>{dateLabel(article.publication_at)}</time></span>
        <span>Updated <time dateTime={article.updated_at.toISOString()}>{dateLabel(article.updated_at)}</time></span>
        <span>{readingTime} min read</span>
      </div>
      {article.tags.length > 0 && <nav className="insight-taxonomy" aria-label="Article tags">
        {article.tags.map(tag => <Link key={tag} href={`/insights/tag/${tag}`}>{tag.replaceAll("-", " ")}</Link>)}
      </nav>}
    </header>
    <InsightCover src={article.cover} alt={article.cover_alt} />
    <ArticleMarkdown body={article.body} />
    {otherArticles.length > 0 && <section className="insight-section">
      <h2>Related articles</h2>
      <ul className="insight-taxonomy">{otherArticles.map(item => <li key={item.id}><Link href={`/insights/${item.slug}`}>{item.title}</Link></li>)}</ul>
    </section>}
  </article>;
}
