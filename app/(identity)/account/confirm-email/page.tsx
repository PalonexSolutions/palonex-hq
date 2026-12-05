import Link from "next/link";
import { IdentityForm } from "@/features/identity/forms";
import { IdentityPanel, privatePageMetadata, publicAccount } from "@/features/identity/page";

export const metadata = privatePageMetadata("Confirm email change");

export default async function ConfirmEmailChangePage() {
  const account = await publicAccount();
  return <IdentityPanel title="Confirm email change"
    description="Confirm from the PaLoNex account that requested the change. Confirmation signs you out on all devices.">
    {account ? <IdentityForm mode="confirm-email-change" /> :
      <p>Sign in to your existing account, then reopen the link from your inbox.</p>}
    <div className="identity-links"><Link href="/login">Log in</Link></div>
  </IdentityPanel>;
}
