import "@/app/internhub/internhub.css";
import { recruitmentPage } from "@/features/internhub/access";
import { RecruitmentLinks } from "@/features/internhub/view";

export default async function RecruitmentLayout({children}:{children:React.ReactNode}) {
  const actor = await recruitmentPage();
  return <div className="internhub-workspace"><RecruitmentLinks manager={actor.role==="manager"}/>{children}</div>;
}
