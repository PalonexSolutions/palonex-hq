import { z } from "zod";
import { applicationInput, profileInput } from "@/features/internhub/schema";
import { checkOrigin } from "@/lib/server/enquiry-security";
import { apiRequest, HttpError, readJson } from "@/lib/server/http";
import { requireIdentity, limitIdentity } from "@/lib/server/identity-auth";
import { saveCandidateProfile, submitApplication, withdrawApplication } from "@/lib/server/internhub";

export async function POST(request: Request, { params }: RouteContext<"/api/internhub/[resource]">) {
  const response = apiRequest("internhub.candidate_action_failed");
  try {
    const candidate = await requireIdentity(request.headers);
    checkOrigin(request);
    const { resource } = await params;
    const body = await readJson(request, 18_000);
    if (resource === "profile") {
      const parsed = profileInput.safeParse(body);
      if (!parsed.success) throw new HttpError(400, "Check the required profile fields and their lengths.");
      await limitIdentity(request,"intern_profile",candidate.id);
      await saveCandidateProfile(candidate,parsed.data);
      return response.json({ ok:true });
    }
    if (resource === "apply") {
      const parsed = applicationInput.safeParse(body);
      if (!parsed.success) throw new HttpError(400, "Check the application and confirm sharing.");
      await limitIdentity(request,"intern_apply",candidate.id);
      return response.json({id:await submitApplication(candidate,parsed.data.opportunity,parsed.data.statement)},201);
    }
    if (resource === "withdraw") {
      const parsed = z.strictObject({id:z.uuid()}).safeParse(body);
      if (!parsed.success) throw new HttpError(400,"Invalid application reference.");
      await withdrawApplication(candidate,parsed.data.id);
      return response.json({ok:true});
    }
    throw new HttpError(404,"Unknown action.");
  } catch (error) { return response.error(error); }
}
