import type { Metadata } from "next";
import { PlatformIntro } from "@/components/platform-intro";

export const metadata: Metadata = {
  title: "Connect",
  description: "Explore PaLoNex’s plans for a community where developers can share work and collaborate.",
  alternates: { canonical: "/connect" },
};

const topics = [
  { title: "Project showcases", description: "Share a prototype, explain the decisions behind it and ask for feedback." },
  { title: "Technical discussions", description: "Compare approaches, swap lessons and help others work through technical questions." },
  { title: "Collaborative challenges", description: "Explore opportunities to meet collaborators through shared problems and practical challenges." },
];

export default function Connect() {
  return <PlatformIntro
    name="PaLoNex Connect"
    description="A planned community for developers and technology builders to share work and find collaborators."
    purpose="Connect would add a community space to the PaLoNex ecosystem, alongside its engineering tools and learning plans. The proposed platform would help people share what they are building and learn from others working on similar problems."
    topics={topics}
    interest="The community portal is planned. You can use the enquiry form today to suggest a collaboration or ask about participating."
    enquiryHref="/contact?category=collaboration"
    enquiryLabel="Contact us about Connect"
  />;
}
