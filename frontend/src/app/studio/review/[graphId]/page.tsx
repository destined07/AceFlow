import type { Metadata } from "next";

import { GraphReview } from "@/components/studio/graph-review";

export const metadata: Metadata = {
  title: "Review learning map",
  description: "Review prerequisites, validate, and publish an AceFlow learning map.",
};

export default async function ReviewPage({
  params,
}: {
  params: Promise<{ graphId: string }>;
}) {
  const { graphId } = await params;
  return <GraphReview key={graphId} graphId={graphId} />;
}
