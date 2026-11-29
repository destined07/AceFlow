import type { Metadata } from "next";

import { GraphLibrary } from "@/components/learn/graph-library";

export const metadata: Metadata = {
  title: "Published graphs",
  description: "Open published AceFlow syllabus graphs for exploration.",
};

export default function GraphsPage() {
  return <GraphLibrary />;
}
