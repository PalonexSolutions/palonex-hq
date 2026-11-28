import type { Metadata } from "next";
import { PlatformIntro } from "@/components/platform-intro";

export const metadata: Metadata = {
  title: "InternHub",
  description: "Explore PaLoNex’s plans for practical technology learning and internships.",
  alternates: { canonical: "/internhub" },
};

const topics = [
  { title: "Learning paths", description: "Possible starting points include software development, data literacy and responsible use of AI tools." },
  { title: "Practical projects", description: "Possible projects include building a small web tool, exploring a public dataset or documenting and testing a prototype." },
  { title: "Feedback and reflection", description: "The learning approach would give participants room to explain decisions, learn from feedback and improve their work." },
];

export default function InternHub() {
  return <PlatformIntro
    name="PaLoNex InternHub"
    description="A planned internship and learning platform for students and early-career technologists."
    purpose="InternHub would connect learning with hands-on work inside the PaLoNex ecosystem. The aim is to give learners a practical problem to work through, from defining a task to testing and explaining the result."
    topics={topics}
    interest="Tell us what you’d like to learn or build. There are no open applications through this page."
    enquiryHref="/contact?category=careers"
    enquiryLabel="Contact us about InternHub"
  />;
}
