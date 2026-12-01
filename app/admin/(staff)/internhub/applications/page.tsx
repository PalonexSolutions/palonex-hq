import { recruitmentPage } from "@/features/internhub/access";
import { ApplicationSearch } from "@/features/internhub/search";
import { staffApplications } from "@/lib/server/internhub";
export default async function ReviewInbox() {
  await recruitmentPage();
  const items = await staffApplications("","",1);
  return <><h1>Review applications</h1><ApplicationSearch initial={items.map(item=>({...item,created_at:item.created_at.toISOString()}))}/></>;
}
