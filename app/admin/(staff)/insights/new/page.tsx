import Link from "next/link";
import { publishingPage } from "@/features/insights/access";
import { ArticleEditor } from "@/features/insights/editor";
import { insightCategories } from "@/lib/server/insights";

export default async function NewArticle() {
  const actor = await publishingPage();
  return <section className="insight-section">
    <Link className="text-link" href="/admin/insights">Back to Insights publishing</Link>
    <h1>New article</h1>
    <ArticleEditor categories={await insightCategories()} role={actor.role} />
  </section>;
}
