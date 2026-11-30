import type { Metadata } from "next";

import { GraphWorkspace } from "@/components/learn/graph-workspace";

export const metadata: Metadata = {
  title: "Learning map",
  description: "Explore an AceFlow learning map and open its concepts.",
};

type Props = {
  params: Promise<{ graphId: string }>;
  searchParams: Promise<{ concept?: string | string[]; module?: string | string[] }>;
};

function single(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export default async function GraphPage({ params, searchParams }: Props) {
  const [{ graphId }, query] = await Promise.all([params, searchParams]);
  return (
    <GraphWorkspace
      key={graphId}
      graphId={graphId}
      initialConceptId={single(query.concept)}
      initialModuleId={single(query.module)}
    />
  );
}
