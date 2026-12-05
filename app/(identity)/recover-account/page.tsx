import Link from "next/link";
import { IdentityForm } from "@/features/identity/forms";
import { IdentityPanel, privatePageMetadata } from "@/features/identity/page";

export const metadata = privatePageMetadata("Recover account");

export default function RecoverAccountPage() {
  return <IdentityPanel title="Recover your account" description="Open the recovery link from your inbox and confirm with your current account password.">
    <IdentityForm mode="recover-account" />
    <div className="identity-links"><Link href="/login">Log in</Link></div>
  </IdentityPanel>;
}
