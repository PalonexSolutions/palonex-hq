"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { adminRequest } from "@/features/admin/client";
import type { Article, Category } from "@/lib/server/insights";
import type { ArticleInput, PublishingRole } from "./schema";
import { coverPath } from "./schema";
import { ArticleMarkdown } from "./markdown";
import { InsightCover } from "./cover";
import "./insights.css";

export function ArticleEditor({ article, categories, role }: {
  article?: Article; categories: Category[]; role: PublishingRole;
}) {
  const router = useRouter();
  const [body, setBody] = useState(article?.body ?? "");
  const [cover, setCover] = useState(article?.cover ?? "");
  const [alt, setAlt] = useState(article?.cover_alt ?? "");
  const [preview, setPreview] = useState<{ title: string; excerpt: string; author: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState(false);
  const status = article?.status ?? "draft";
  const readOnly = status === "archived" || (role === "writer" && status !== "draft");
  const canSchedule = ["draft", "in_review", "scheduled"].includes(status);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const action = (submitter?.value || "save") as ArticleInput["action"];
    if ((action === "publish" || action === "archive" || action === "schedule" || (action === "save" && status === "published")) &&
      !window.confirm(action === "save" ? "Update this public article?" : `Confirm ${action}?`)) return;
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? "").trim();
    const date = field("publication_at");
    setPending(true);
    setFeedback("");
    setError(false);
    try {
      const saved = await adminRequest<{ id: string }>("/api/admin/insights" + (article ? `/${article.id}` : ""), article ? "PATCH" : "POST", {
        title: field("title"), slug: field("slug"), excerpt: field("excerpt"), author: field("author"),
        category: field("category"), body, cover, cover_alt: alt,
        tags: field("tags").split(",").map(tag => tag.trim()).filter(Boolean),
        featured: form.has("featured"), action, version: article?.version ?? 0,
        publication_at: action === "schedule" && date ? new Date(date + "Z").toISOString() : undefined,
      });
      setFeedback("Article saved.");
      if (article) router.refresh();
      else router.replace(`/admin/insights/${saved.id}`);
    } catch (error) {
      setError(true);
      setFeedback(error instanceof Error ? error.message : "Unable to save article.");
    } finally {
      setPending(false);
    }
  }

  return <form className="insight-editor" onSubmit={save}>
    <fieldset disabled={readOnly || pending} className="insight-editor">
      <label>Title<input name="title" required maxLength={160} defaultValue={article?.title} /></label>
      <label>Slug<input name="slug" required maxLength={80} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" readOnly={Boolean(article?.publication_at)} defaultValue={article?.slug} /></label>
      <label>Summary<textarea name="excerpt" required maxLength={320} rows={2} defaultValue={article?.excerpt} /></label>
      <label>Public author name<input name="author" required maxLength={120} defaultValue={article?.author} /></label>
      <label>Category<select name="category" required defaultValue={article?.category ?? ""}>
        <option value="">Choose a category</option>
        {categories.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}
      </select></label>
      <label>Tags (comma-separated slugs)<input name="tags" maxLength={820} defaultValue={article?.tags.join(", ")} /></label>
      <label>Cover image path<input value={cover} maxLength={120} onChange={event => setCover(event.target.value)} placeholder="/insights/media/cover.webp" /></label>
      <label>Cover image description<input value={alt} maxLength={240} required={Boolean(cover)} onChange={event => setAlt(event.target.value)} /></label>
      {role !== "writer" && <label className="insight-checkbox"><input name="featured" type="checkbox" defaultChecked={article?.featured} /> Feature in Insights</label>}
      <label>Markdown body<textarea name="body" required rows={18} maxLength={40_000} value={body} onChange={event => setBody(event.target.value)} /></label>
      {article && role !== "writer" && canSchedule && <label>Publication time (UTC)<input name="publication_at" type="datetime-local" defaultValue={article.publication_at ? new Date(article.publication_at).toISOString().slice(0, 16) : undefined} /></label>}
    </fieldset>

    <div className="insight-actions">
      <button type="button" className="button" aria-expanded={Boolean(preview)} aria-controls="article-preview" onClick={event => {
        if (preview) { setPreview(null); return; }
        const form = event.currentTarget.form;
        if (!form) return;
        const value = (name: string) => (form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement).value;
        setPreview({ title: value("title"), excerpt: value("excerpt"), author: value("author") });
      }}>{preview ? "Hide preview" : "Preview article"}</button>
      {!readOnly && <>
        <button className="button" value="save" disabled={pending}>{article ? "Save changes" : "Save draft"}</button>
        {article && status === "draft" && <button className="button" value="review" disabled={pending}>Submit for review</button>}
        {article && role !== "writer" && <>
          {status !== "published" && <button className="button" value="publish" disabled={pending}>Publish now</button>}
          {canSchedule && <button className="button" value="schedule" disabled={pending}>Schedule</button>}
          <button className="button" value="archive" disabled={pending}>Archive</button>
        </>}
      </>}
    </div>
    <p role={error ? "alert" : "status"}>{feedback}</p>
    <section id="article-preview" className="insight-feature" hidden={!preview}>
      <h2>Private preview</h2>
      {preview && <>
        {preview.title && <h3>{preview.title}</h3>}
        {preview.excerpt && <p>{preview.excerpt}</p>}
        {preview.author && <p className="insight-meta">{preview.author}</p>}
        {coverPath.safeParse(cover).success && <InsightCover src={cover} alt={alt} />}
        <ArticleMarkdown body={body} />
      </>}
    </section>
  </form>;
}

export function CategoryEditor() {
  const router = useRouter();
  const [feedback, setFeedback] = useState("");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setFailed(false);
    setFeedback("");
    try {
      await adminRequest("/api/admin/insights/categories", "POST", { slug: fields.get("slug"), name: fields.get("name") });
      setFeedback("Category saved.");
      router.refresh();
    } catch (error) {
      setFailed(true);
      setFeedback(error instanceof Error ? error.message : "Unable to save category.");
    } finally {
      setPending(false);
    }
  }

  return <form className="insight-editor" onSubmit={save}>
    <label>Category slug<input name="slug" required maxLength={80} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" /></label>
    <label>Category name<input name="name" required maxLength={100} /></label>
    <div><button className="button" disabled={pending}>Save category</button></div>
    <p role={failed ? "alert" : "status"}>{feedback}</p>
  </form>;
}
