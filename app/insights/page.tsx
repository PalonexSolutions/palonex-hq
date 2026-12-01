import type { Metadata } from "next";
import { InsightsListing } from "@/features/insights/public";

export const dynamic = "force-dynamic";
const description = "Engineering, research, technology and company updates from PaLoNex.";
export const metadata: Metadata = {
  title: "Insights", description, alternates: { canonical: "/insights" },
  openGraph: { title: "PaLoNex Insights", description, url: "/insights", type: "website" },
};

export default async function Insights({ searchParams }: PageProps<"/insights">) {
  return <InsightsListing params={await searchParams} title="Insights & Knowledge Hub" />;
}
