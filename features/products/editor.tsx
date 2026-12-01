"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { adminRequest } from "@/features/admin/client";
import type { ManagedProduct } from "@/lib/server/products";
import { productMotifs, productStatusLabels, productTransitions, type ProductInput, type ProductRole } from "./schema";

type Detail = ProductInput["capabilities"][number];
type Category = { slug: string; name: string };
const emptyDetail = () => ({ title: "", text: "" });

function DetailFields({ label, name, initial }: { label: string; name: string; initial: Detail[] }) {
  const [count, setCount] = useState(initial.length || 1);
  return <fieldset className="admin-form product-detail-fields">
    <legend>{label}</legend>
    {Array.from({ length: count }, (_, index) => <div className="admin-form" key={index}>
      <label>{label} {index + 1} title<input name={name + "-title"} required maxLength={100} defaultValue={initial[index]?.title} /></label>
      <label>{label} {index + 1} description<textarea name={name + "-text"} required maxLength={500} rows={2} defaultValue={initial[index]?.text} /></label>
    </div>)}
    <div className="admin-actions">
      <button type="button" className="button" disabled={count === 10} onClick={() => setCount(count + 1)}>Add item</button>
      <button type="button" className="button" disabled={count === 1} onClick={() => setCount(count - 1)}>Remove last item</button>
    </div>
  </fieldset>;
}

export function ProductEditor({ product, categories, destinations, role }: {
  product?: ManagedProduct; categories: Category[]; destinations: string[]; role: ProductRole;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const publisher = role === "publisher";
  const status = product?.status ?? "concept";
  const statusChoices = [status, ...productTransitions[status]];
  const placementEditable = publisher && Boolean(product);
  const fields = [
    ["description", "Short description", 320], ["problem", "Problem", 1600],
    ["solution", "Product approach", 1600], ["audience", "Intended audience", 1000],
    ["direction", "Technical context and direction", 1600], ["seo_description", "SEO description (optional)", 320],
  ] as const;

  function destinationSelect(name: "application_url" | "website_url", label: string) {
    const current = product?.[name] ?? "";
    return <label>{label}<select name={name} defaultValue={current}>
      <option value="">No destination</option>
      {current && !destinations.includes(current) && <option value={current}>Approval revoked (hidden from public pages)</option>}
      {destinations.map(url => <option key={url} value={url}>{url}</option>)}
    </select></label>;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "").trim();
    const collection = (key: string) => form.getAll(key + "-title").map((title, index) => ({
      title: String(title), text: String(form.getAll(key + "-text")[index]),
    }));
    const body = {
      slug: product?.slug ?? value("slug"), name: value("name"), category: value("category"),
      description: value("description"), headline: value("headline"), motif: value("motif"),
      problem: value("problem"), solution: value("solution"), audience: value("audience"), direction: value("direction"),
      capabilities: collection("capability"), use_cases: collection("use-case"), use_cases_first: form.has("use_cases_first"),
      seo_title: value("seo_title") || null, seo_description: value("seo_description") || null, version: product?.version ?? 0,
      status: placementEditable ? value("status") : status, published: placementEditable && form.has("published"),
      featured: placementEditable ? form.has("featured") : product?.featured ?? false,
      sort_order: placementEditable ? Number(value("sort_order")) : product?.sort_order ?? 100,
      application_url: placementEditable ? value("application_url") || null : product?.application_url ?? null,
      website_url: placementEditable ? value("website_url") || null : product?.website_url ?? null,
    };
    if ((body.published || product?.published) && !window.confirm("Save changes to the public catalog?")) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      await adminRequest(product ? `/api/admin/products/${product.slug}` : "/api/admin/products", product ? "PATCH" : "POST", body);
      setFeedback("Product saved.");
      if (product) router.refresh();
      else router.replace(`/admin/products/${body.slug}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to save this product.");
    } finally {
      setBusy(false);
    }
  }

  return <form method="post" className="admin-form" onSubmit={submit}>
    <fieldset className="admin-form" disabled={busy}>
      <legend>Product information</legend>
      <label>Name<input name="name" required maxLength={120} defaultValue={product?.name} /></label>
      <label>Slug<input name="slug" required maxLength={80} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" readOnly={Boolean(product)} defaultValue={product?.slug} /></label>
      <label>Category<select name="category" required defaultValue={product?.category ?? ""}><option value="">Choose a category</option>
        {categories.map(category => <option key={category.slug} value={category.slug}>{category.name}</option>)}</select></label>
      <label>Headline<input name="headline" required maxLength={150} defaultValue={product?.headline} /></label>
      <label>Artwork<select name="motif" defaultValue={product?.motif ?? "rings"}>
        {productMotifs.map(motif => <option key={motif} value={motif}>{motif}</option>)}</select></label>
      {fields.map(([key, label, max]) => <label key={key}>{label}
        <textarea name={key} required={key !== "seo_description"} maxLength={max} defaultValue={product?.[key] ?? ""} rows={3} /></label>)}
      <label>SEO title (optional)<input name="seo_title" maxLength={90} defaultValue={product?.seo_title ?? ""} /></label>
      <DetailFields label="Capability" name="capability" initial={product?.capabilities ?? [emptyDetail()]} />
      <DetailFields label="Use case" name="use-case" initial={product?.use_cases ?? [emptyDetail()]} />
      <label className="product-checkbox"><input type="checkbox" name="use_cases_first" defaultChecked={product?.use_cases_first} /> Show use cases first</label>
      {placementEditable && <fieldset className="admin-form product-detail-fields">
        <legend>Publication and destinations</legend>
        <label>Lifecycle<select name="status" defaultValue={status}>{statusChoices.map(value =>
          <option key={value} value={value}>{productStatusLabels[value]}</option>)}</select></label>
        <label className="product-checkbox"><input type="checkbox" name="published" defaultChecked={product?.published} /> Show in the public catalog</label>
        <label className="product-checkbox"><input type="checkbox" name="featured" defaultChecked={product?.featured} /> Feature in the portfolio</label>
        <label>Sort order<input name="sort_order" type="number" min={0} max={32767} required defaultValue={product?.sort_order ?? 100} /></label>
        {destinationSelect("application_url", "Approved application URL")}
        {destinationSelect("website_url", "Approved product website")}
      </fieldset>}
      <button className="button primary" disabled={busy}>{busy ? "Saving…" : product ? "Save product" : "Create private concept"}</button>
    </fieldset>
    {error && <p role="alert" className="admin-error">{error}</p>}
    {feedback && <p role="status">{feedback}</p>}
  </form>;
}

export function ProductCategoryEditor() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [failed, setFailed] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setFeedback("");
    setFailed(false);
    try {
      await adminRequest("/api/admin/products/categories", "POST", { slug: form.get("slug"), name: form.get("name") });
      setFeedback("Category saved.");
      router.refresh();
    } catch (error) {
      setFailed(true);
      setFeedback(error instanceof Error ? error.message : "Unable to save the category.");
    } finally { setBusy(false); }
  }
  return <form method="post" className="admin-form" onSubmit={submit}>
    <label>Category slug<input name="slug" required maxLength={80} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" /></label>
    <label>Category name<input name="name" required maxLength={100} /></label>
    <button className="button" disabled={busy}>Save category</button>
    {feedback && <p role={failed ? "alert" : "status"}>{feedback}</p>}
  </form>;
}
