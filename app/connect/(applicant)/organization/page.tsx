import { verifiedAccountPage } from "@/features/identity/page";
import { OrganizationForm } from "@/features/connect/forms";
import { getOrganization } from "@/lib/server/connect";

export default async function Organization() {
  const actor = await verifiedAccountPage();
  return <><h1>Organization profile</h1><p>Optional. Include this profile when submitting on behalf of an organization.
    Your verified account is the contact. Edits apply to future requests.</p>
    <OrganizationForm value={await getOrganization(actor.id)}/></>;
}
