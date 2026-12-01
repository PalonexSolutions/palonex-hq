import { reportPeriod } from "@/features/admin/schema";
import { requireAdmin } from "@/lib/server/admin-auth";
import { checkOrigin } from "@/lib/server/enquiry-security";
import { handleError, HttpError, readJson } from "@/lib/server/http";
import { requireOperations } from "@/lib/server/operations-access";
import { operationsReport, reportCSV } from "@/lib/server/operations-reports";

export async function POST(request: Request) {
  try {
    const actor = await requireAdmin(request.headers);
    checkOrigin(request);
    await requireOperations(actor.id, true);
    const parsed = reportPeriod.safeParse(await readJson(request, 256));
    if (!parsed.success) throw new HttpError(400, "Choose a valid report period.");
    const csv = reportCSV(parsed.data, await operationsReport(parsed.data));
    return new Response(csv, { headers: {
      "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="palonex-operations.csv"',
      "Cache-Control": "private, no-store",
    } });
  } catch (error) {
    return handleError("admin.operations_export_failed", error);
  }
}
