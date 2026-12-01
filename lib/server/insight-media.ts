import "server-only";
import { open } from "node:fs/promises";
import { join } from "node:path";
import { coverPath } from "../../features/insights/schema.ts";
import { HttpError } from "./http.ts";

export async function validateInsightCover(path: string) {
  if (!path) return;
  if (!coverPath.safeParse(path).success) throw new HttpError(400, "Choose a repository-managed cover image.");
  const file = await open(join(process.cwd(), "public", path), "r").catch(() => null);
  if (!file) throw new HttpError(400, "That cover image is unavailable.");
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size < 12 || stat.size > 2_000_000) {
      throw new HttpError(400, "Cover images must be smaller than 2 MB.");
    }
    const header = Buffer.alloc(12);
    await file.read(header, 0, header.length, 0);
    const valid = path.endsWith(".png") ? header.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
      : path.endsWith(".webp") ? header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8, 12) === "WEBP"
        : header.subarray(0, 3).toString("hex") === "ffd8ff";
    if (!valid) throw new HttpError(400, "The cover format does not match its extension.");
  } finally {
    await file.close();
  }
}
