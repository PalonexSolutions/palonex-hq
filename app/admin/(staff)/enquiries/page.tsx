import { operationsPage } from "@/features/admin/operations-access";
import { EnquiryList } from "@/features/admin/enquiry-list";
import { operationsStaff } from "@/lib/server/admin-enquiries";
import { inboxPage, listEnquiries } from "@/lib/server/enquiries";
import { enquiryScope } from "@/lib/server/operations-access";

export default async function AdminEnquiries() {
  const actor = await operationsPage();
  const [initial, staff] = await Promise.all([
    listEnquiries({}, enquiryScope(actor)),
    actor.role === "manager" ? operationsStaff() : [],
  ]);
  return <>
    <h1>Enquiries</h1>
    <EnquiryList initial={inboxPage(initial)} staff={staff} manager={actor.role === "manager"} />
  </>;
}
