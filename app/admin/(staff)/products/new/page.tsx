import Link from "next/link";
import { productPage } from "@/features/products/access";
import { ProductEditor } from "@/features/products/editor";
import { productCategories } from "@/lib/server/products";

export default async function NewProduct() {
  const actor = await productPage();
  return <>
    <Link className="text-link admin-back" href="/admin/products">Back to product management</Link>
    <h1>New product concept</h1>
    <ProductEditor role={actor.role} categories={await productCategories()} destinations={[]} />
  </>;
}
