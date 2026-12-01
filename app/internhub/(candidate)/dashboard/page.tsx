import Link from "next/link";
import { candidatePage } from "@/features/internhub/access";
import { label } from "@/features/internhub/view";
import { candidateProfile, candidateApplications } from "@/lib/server/internhub";
export default async function CandidateHome() {
  const user = await candidatePage();
  const [profile,apps] = await Promise.all([candidateProfile(user.id),candidateApplications(user.id,1)]);
  return <>
    <h1>Candidate dashboard</h1>
    <p>{profile?"Your candidate profile is complete.":"Complete your candidate profile to apply."} <Link className="text-link" href="/internhub/profile">Edit profile</Link></p>
    <section className="card admin-section"><h2>Recent applications</h2>
      {apps.length?<ul className="admin-rows">{apps.slice(0,5).map(item=><li key={item.id}>
        <Link className="text-link" href={`/internhub/applications/${item.id}`}>{item.title}</Link> · {label(item.status)}
      </li>)}</ul>:<p>You haven’t submitted an application yet.</p>}
    </section>
  </>;
}
