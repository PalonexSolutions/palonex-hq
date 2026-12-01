import Link from "next/link";
import { PageIntro } from "@/components/site";
import { insightCategories, listInsights } from "@/lib/server/insights";
import { listingFilters } from "./schema";
import "./insights.css";

type Params = Record<string, string | string[] | undefined>;
type Item = Awaited<ReturnType<typeof listInsights>>["articles"][number];
export const insightsOrigin = "https://palonexsolutions.in";
export const dateLabel = (date: Date) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(date);

function ArticleRow({ item }: { item: Item }) {
  return <article className="insight-row">
    <div className="insight-meta"><Link href={`/insights/category/${item.category}`}>{item.category_name}</Link>
      <time dateTime={item.publication_at.toISOString()}>{dateLabel(item.publication_at)}</time></div>
    <h3><Link href={`/insights/${item.slug}`}>{item.title}</Link></h3>
    <p>{item.excerpt}</p>
  </article>;
}

export async function InsightsListing({ params, title, path = "/insights", category, tag }: {
  params: Params; title: string; path?: string; category?: string; tag?: string;
}) {
  const filters = listingFilters({ ...params, category: category ?? params.category, tag: tag ?? params.tag });
  const home = path === "/insights" && !filters.q && !filters.category && !filters.tag && filters.page === 1;
  const [listing, categories, featured, engineering, research, news] = await Promise.all([
    listInsights(filters),
    insightCategories(),
    home ? listInsights(filters, true) : null,
    home ? listInsights({ ...filters, category: "engineering" }) : null,
    home ? listInsights({ ...filters, category: "research" }) : null,
    home ? listInsights({ ...filters, category: "company-news" }) : null,
  ]);
  const lead = featured?.articles[0];
  const latest = listing.articles.filter(item => item.id !== lead?.id);
  const sections = [
    { title: "Engineering and research", articles: [engineering?.articles.find(item => item.id !== lead?.id), research?.articles.find(item => item.id !== lead?.id)].filter((item): item is Item => Boolean(item)) },
    { title: "Company announcements", articles: news?.articles.filter(item => item.id !== lead?.id).slice(0, 2) ?? [] },
  ];
  function pageLink(page: number) {
    const query = new URLSearchParams({ page: String(page) });
    if (filters.q) query.set("q", filters.q);
    if (filters.category && !category) query.set("category", filters.category);
    if (filters.tag && !tag) query.set("tag", filters.tag);
    return `${path}?${query}`;
  }
  return <div className="shell content-page insights-page">
    <PageIntro label="PaLoNex publishing" title={title}>Articles on engineering, research, technology and what’s changing at PaLoNex.</PageIntro>
    <form className="insight-filters" action={path}>
      <label>Search articles<input type="search" name="q" maxLength={100} defaultValue={filters.q} /></label>
      {!category && <label>Category<select name="category" defaultValue={filters.category ?? ""}>
        <option value="">All categories</option>
        {categories.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}
      </select></label>}
      {!tag && <label>Tag<input name="tag" placeholder="e.g. machine-learning" maxLength={80} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" defaultValue={filters.tag} /></label>}
      <button className="button" type="submit">Apply filters</button>
    </form>
    <nav className="insight-taxonomy" aria-label="Insights categories">
      {categories.map(item => <Link key={item.slug} href={`/insights/category/${item.slug}`}>{item.name}</Link>)}
    </nav>
    {lead && <section className="insight-feature"><h2>Featured article</h2><ArticleRow item={lead} /></section>}
    {(!lead || latest.length > 0) && <section className="insight-section">
      <h2>{home ? "Latest articles" : "Articles"}</h2>
      {latest.length ? latest.map(item => <ArticleRow key={item.id} item={item} />)
        : <p className="lede">{home ? "There are no published articles yet." : "No articles match this view."}</p>}
      {(filters.page > 1 || listing.more) && <nav className="insight-taxonomy" aria-label="Article pages">
        {filters.page > 1 && <Link href={pageLink(filters.page - 1)}>Previous page</Link>}
        {listing.more && filters.page < 9999 && <Link href={pageLink(filters.page + 1)}>Next page</Link>}
      </nav>}
    </section>}
    {sections.filter(section => section.articles.length).map(section => <section className="insight-section" key={section.title}>
      <h2>{section.title}</h2>
      {section.articles.map(item => <ArticleRow key={item.id} item={item} />)}
    </section>)}
  </div>;
}
