export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export type Health = {
  status: "ok" | "degraded";
  service: string;
  version: string;
  environment: string;
  phase: string;
  llm_provider: string;
  database: "ok" | "unavailable";
};

export async function fetchHealth(signal?: AbortSignal): Promise<Health> {
  const response = await fetch(`${API_URL}/api/health`, {
    signal,
    cache: "no-store",
  });
  const body = (await response.json()) as Health;
  if (!response.ok && response.status !== 503) {
    throw new Error(`API returned ${response.status}`);
  }
  return body;
}
