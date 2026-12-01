import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { publishingPage } from "@/features/insights/access";
import { ArticleEditor } from "@/features/insights/editor";
import { adminInsight, insightAudit, insightCategories } from "@/lib/server/insights";

export default async function EditArticle({ params }: PageProps<"/admin/insights/[id]">) {
  const actor = await publishingPage();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const article = await adminInsight(actor, id.data);
  if (!article) notFound();
  const [categories, audit] = await Promise.all([insightCategories(), insightAudit(article.id)]);
  const live = article.status === "published" || (article.status === "scheduled" && article.publication_at && article.publication_at <= new Date());
  return <div className="insight-section">
    <Link className="text-link" href="/admin/insights">Back to Insights publishing</Link>
    <h1>Edit article</h1>
    <p className="lede">{live ? "published" : article.status.replaceAll("_", " ")}</p>
    {live && <Link className="text-link" href={`/insights/${article.slug}`}>View public article</Link>}
    <ArticleEditor article={live ? { ...article, status: "published" } : article} categories={categories} role={actor.role} />
    <section className="insight-section">
      <h2>Recent publishing activity</h2>
      <ul>{audit.map(record => <li className="insight-row" key={record.id}>
        <time dateTime={record.created_at.toISOString()}>{record.created_at.toISOString()}</time> · {record.action} · {record.next_status.replaceAll("_", " ")}
      </li>)}</ul>
    </section>
  </div>;
}
