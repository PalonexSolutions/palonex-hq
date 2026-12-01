"use client";

import Image from "next/image";
import { useState } from "react";

export function InsightCover({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState("");
  if (!src || src === failed) return null;
  return <Image className="insight-cover" src={src} alt={alt} width={1200} height={675} unoptimized
    onError={() => setFailed(src)} />;
}
