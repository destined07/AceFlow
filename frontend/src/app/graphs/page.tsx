import type { Metadata } from "next";

import { GraphLibrary } from "@/components/learn/graph-library";

export const metadata: Metadata = {
  title: "Your learning maps",
  description: "Open and continue your AceFlow learning maps.",
};

export default function GraphsPage() {
  return <GraphLibrary />;
}
