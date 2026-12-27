import type { Metadata } from "next";

export function publicMetadata(url: string, title: string, description: string): Metadata {
  return {
    title, description,
    alternates: { canonical: url },
    openGraph: {
      title, description, url, type: "website", siteName: "PaLoNex",
      images: [{ url: "/brand/palonex-name-slogan.png", width: 602, height: 227, alt: "PaLoNex" }],
    },
  };
}
