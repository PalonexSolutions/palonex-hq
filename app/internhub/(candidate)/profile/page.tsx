import Link from "next/link";
import { candidatePage } from "@/features/internhub/access";
import { ProfileForm } from "@/features/internhub/forms";
import { candidateProfile } from "@/lib/server/internhub";
export default async function Profile() {
  const user = await candidatePage();
  const profile = await candidateProfile(user.id);
  return <>
    <h1>Candidate profile</h1>
    <p>{user.name} · {user.email}</p>
    <p>{profile?"Your profile is ready to use in applications.":"Complete education, institution and skills before applying."}</p>
    <p>Applications retain a snapshot of the information you share. Resume uploads are currently unavailable. <Link className="text-link" href="/privacy">Recruitment privacy information</Link></p>
    <ProfileForm profile={profile}/>
  </>;
}
