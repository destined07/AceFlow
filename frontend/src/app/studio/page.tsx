import type { Metadata } from "next";

import { Studio } from "@/components/studio/studio";

export const metadata: Metadata = {
  title: "Studio",
  description: "Phase 1: turn a syllabus into a reviewable prerequisite graph.",
};

export default function StudioPage() {
  return (
    <main className="min-h-screen">
      <h1 className="sr-only">Syllabus to graph studio</h1>
      <Studio />
    </main>
  );
}
