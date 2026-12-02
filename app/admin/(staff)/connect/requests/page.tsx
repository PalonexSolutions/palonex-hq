import { connectStaffPage } from "@/features/connect/access";
import { ApplicationSearch } from "@/features/internhub/search";
import { staffRequests } from "@/lib/server/connect";
export default async function Requests() {
  await connectStaffPage();
  const items = await staffRequests("","",1);
  return <><h1>Collaboration requests</h1>
    <ApplicationSearch connect initial={items.map(item=>({id:item.id,title:item.title,status:item.status,created_at:item.submitted_at?.toISOString()??""}))}/>
  </>;
}
