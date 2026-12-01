import type { ReactNode } from "react";
import "./company-story.css";

export function StorySection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="story-section">
      <h2>{title}</h2>
      <div className="story-copy">{children}</div>
    </section>
  );
}
