import type { Metadata } from "next";
import { candidatePage } from "@/features/internhub/access";
import { CandidateLinks } from "@/features/internhub/view";

export const metadata: Metadata = { title:"Candidate portal",robots:{index:false,follow:false} };
export default async function CandidateLayout({children}:{children:React.ReactNode}) {
  await candidatePage();
  return <div className="shell content-page internhub-workspace"><CandidateLinks />{children}</div>;
}
