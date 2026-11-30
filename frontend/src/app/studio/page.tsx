import type { Metadata } from "next";

import { Studio } from "@/components/studio/studio";

export const metadata: Metadata = {
  title: "Learn",
  description: "Turn a syllabus into a visual learning map you can follow concept by concept.",
};

export default function StudioPage() {
  return (
    <main className="min-h-screen">
      <h1 className="sr-only">Syllabus to graph studio</h1>
      <Studio />
    </main>
  );
}
