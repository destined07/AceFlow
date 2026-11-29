import type { Metadata } from "next";

import { ConceptPage } from "@/components/learn/concept-page";

export const metadata: Metadata = {
  title: "Concept",
  description: "Syllabus evidence and prerequisite context for an AceFlow concept.",
};

export default async function LearnConceptPage({
  params,
}: {
  params: Promise<{ graphId: string; conceptId: string }>;
}) {
  const { graphId, conceptId } = await params;
  return <ConceptPage key={`${graphId}:${conceptId}`} graphId={graphId} conceptId={conceptId} />;
}
