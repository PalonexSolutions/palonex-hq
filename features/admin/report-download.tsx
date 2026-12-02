"use client";

import { useState } from "react";

export function ReportDownload({ period, endpoint="/api/admin/reports", filename="palonex-operations.csv" }: {
  period: { start: string; end: string }; endpoint?: string; filename?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function download() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(period),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error ?? "Unable to download the report.");
      }
      const url = URL.createObjectURL(await response.blob());
      try {
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        link.click();
      } finally { URL.revokeObjectURL(url); }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to download the report.");
    } finally { setBusy(false); }
  }

  return <div className="admin-actions">
    <button className="button" type="button" onClick={download} disabled={busy}>
      {busy ? "Preparing CSV…" : "Download aggregate CSV"}
    </button>
    {error && <p role="alert" className="admin-error">{error}</p>}
  </div>;
}
