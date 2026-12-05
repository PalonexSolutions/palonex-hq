import Link from "next/link";

export default function PublicAccountNotFound() {
  return <section className="card admin-section">
    <h1>Public account unavailable</h1>
    <p>The account could not be opened.</p>
    <Link href="/admin/accounts" prefetch={false}>Back to public accounts</Link>
  </section>;
}
