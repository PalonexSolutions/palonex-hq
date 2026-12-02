import { randomUUID } from "node:crypto";
import { verifiedAccountPage } from "@/features/identity/page";
import { ProposalForm } from "@/features/connect/forms";
import { slug } from "@/features/connect/schema";
import { getOpportunity,getOrganization } from "@/lib/server/connect";

export default async function NewProposal({searchParams}:PageProps<"/connect/requests/new">) {
  const actor = await verifiedAccountPage();
  const key = slug.safeParse((await searchParams).opportunity);
  const [organization,opportunity] = await Promise.all([getOrganization(actor.id),key.success?getOpportunity(key.data):null]);
  return <><h1>New collaboration proposal</h1>
    <p>Save a draft first. Avoid including financial details, identity numbers or private documents.</p>
    <ProposalForm id={randomUUID()} opportunity={opportunity?.slug} hasOrganization={Boolean(organization)}/></>;
}
