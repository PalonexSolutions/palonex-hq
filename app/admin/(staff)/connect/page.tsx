import { connectStaffPage } from "@/features/connect/access";
import { RequestList } from "@/features/connect/view";
import { staffRequests } from "@/lib/server/connect";
export default async function ConnectOverview() {
  await connectStaffPage();
  const items = await staffRequests("","",1);
  return <><h1>Connect workspace</h1>
    <section className="card admin-section"><h2>Recent proposals</h2><RequestList items={items.slice(0,5)} staff/></section>
  </>;
}
