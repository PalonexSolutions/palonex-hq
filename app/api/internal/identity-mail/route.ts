import { z } from "zod";
import { handleError, HttpError, json, readJson } from "@/lib/server/http";
import { deliverIdentityMail } from "@/lib/server/identity-mail";
import { authorizeWorker, workerProvider } from "@/lib/server/worker";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const selectionBody = z.strictObject({ jobId: z.uuid() });

export function GET(request: Request) {
  return run(request, false);
}

export function POST(request: Request) {
  return run(request, true);
}

async function run(request: Request, singleJob: boolean) {
  try {
    if (!authorizeWorker(request)) return json({ status: "paused" });
    let selection: { jobId: string; kind: "verify" } | undefined;
    if (singleJob) {
      const parsed = selectionBody.safeParse(await readJson(request, 256));
      if (!parsed.success) throw new HttpError(400, "Provide a valid verification job ID.");
      selection = { jobId: parsed.data.jobId, kind: "verify" };
    }
    const from = process.env.IDENTITY_EMAIL_FROM;
    if (!from) throw new HttpError(503, "Identity email is not configured.");
    const summary = await deliverIdentityMail(workerProvider(), from, selection);
    console.info(JSON.stringify({ event: "identity.mail_run_completed", ...summary }));
    return json(summary);
  } catch (error) { return handleError("identity.mail_worker_failed", error); }
}
