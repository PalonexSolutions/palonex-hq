import { verifiedAccountPage } from "@/features/identity/page";
import { Pagination,RequestList,pageNumber } from "@/features/connect/view";
import { applicantRequests } from "@/lib/server/connect";

export default async function Dashboard({searchParams}:PageProps<"/connect/dashboard">) {
  const actor = await verifiedAccountPage();
  const page = pageNumber((await searchParams).page);
  const items = await applicantRequests(actor.id,page);
  return <><h1>My collaboration requests</h1><RequestList items={items.slice(0,20)}/>
    <Pagination page={page} more={items.length>20} href={next=>`?page=${next}`}/></>;
}
