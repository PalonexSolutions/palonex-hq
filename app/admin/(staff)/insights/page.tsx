import Link from "next/link";
import { publishingPage } from "@/features/insights/access";
import { CategoryEditor } from "@/features/insights/editor";
import { listingFilters, statuses } from "@/features/insights/schema";
import { adminInsights, insightCategories } from "@/lib/server/insights";

export default async function PublishingDashboard({ searchParams }: PageProps<"/admin/insights">) {
  const actor = await publishingPage();
  const { page } = listingFilters(await searchParams);
  const dashboard = await adminInsights(actor, page);
  const categories = actor.role === "administrator" ? await insightCategories() : [];
  return <div className="insight-section">
    <h1>Insights publishing</h1>
    <p className="lede">{actor.role === "writer" ? "Your articles" : "All articles"} · {dashboard.counts.reduce((sum, row) => sum + row.count, 0)} total</p>
    <dl className="insight-taxonomy">{statuses.map(status => <div key={status}>
      <dt>{status.replaceAll("_", " ")}</dt>
      <dd>{dashboard.counts.find(row => row.status === status)?.count ?? 0}</dd>
    </div>)}</dl>
    <Link className="button" href="/admin/insights/new">New article</Link>
    <section className="insight-section">
      <h2>Recently updated</h2>
      {dashboard.articles.length ? <ul>{dashboard.articles.map(article => <li className="insight-row" key={article.id}>
        <Link className="text-link" href={`/admin/insights/${article.id}`}>{article.title}</Link>
        <p>{article.status.replaceAll("_", " ")} · <time dateTime={article.updated_at.toISOString()}>{article.updated_at.toISOString().slice(0, 10)}</time></p>
      </li>)}</ul> : <p className="lede">No articles on this page.</p>}
      <nav className="insight-taxonomy" aria-label="Publishing pages">
        {page > 1 && <Link href={`?page=${page - 1}`}>Previous page</Link>}
        {dashboard.more && page < 9999 && <Link href={`?page=${page + 1}`}>Next page</Link>}
      </nav>
    </section>
    {actor.role === "administrator" && <section className="insight-section">
      <h2>Manage categories</h2>
      <p className="lede">Use an existing slug to update its display name.</p>
      <ul className="insight-taxonomy">{categories.map(category => <li key={category.slug}>{category.name} ({category.slug})</li>)}</ul>
      <CategoryEditor />
    </section>}
  </div>;
}
