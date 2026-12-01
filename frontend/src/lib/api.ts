export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(
  /\/$/,
  "",
);

export function apiUrl(path: string): string {
  return `${API_URL}/${path.replace(/^\//, "")}`;
}

export type Health = {
  status: "ok" | "degraded";
  service: string;
  version: string;
  environment: string;
  phase: string;
  llm_provider: string;
  database: "ok" | "unavailable";
};

export type User = {
  id: string;
  email: string;
  created_at: string;
  is_demo: boolean;
};

export type DocumentOut = {
  id: string;
  filename: string;
  content_type: string;
  sha256: string;
  byte_size: number;
  page_count: number;
  char_count: number;
  extractor: string;
  extractor_version: string;
  created_at: string;
};

export type JobStatus = "queued" | "running" | "succeeded" | "failed";

export type JobResult = {
  graph_id?: string;
  version_id?: string;
};

export type JobOut = {
  id: string;
  type: string;
  status: JobStatus;
  owner_id: string | null;
  attempts: number;
  error: string | null;
  result: JobResult | null;
  created_at: string;
  updated_at: string;
};

export type GenerateOut = {
  job_id: string;
  status: "queued";
};

export type ValidationIssue = {
  code: string;
  path: string;
  message: string;
};

export type ValidationOut = {
  valid: boolean;
  issues: ValidationIssue[];
};

export type SourceSpan = {
  id: string;
  page_number: number;
  char_start: number;
  char_end: number;
  quote: string;
};

export type ConceptKind = "unit" | "topic" | "subtopic" | "concept";
export type EdgeStatus = "proposed" | "accepted" | "rejected";
export type Origin = "analyst" | "user";

export type NodeOut = {
  id: string;
  kind: ConceptKind;
  title: string;
  description: string;
  parent_id: string | null;
  confidence: number;
  origin: Origin;
  order_index: number;
  source_span: SourceSpan | null;
};

export type EdgeOut = {
  id: string;
  prerequisite_node_id: string;
  dependent_node_id: string;
  rationale: string;
  confidence: number;
  origin: Origin;
  status: EdgeStatus;
  source_span: SourceSpan | null;
};

export type DocumentBrief = {
  id: string;
  filename: string;
  page_count: number;
};

export type VersionOut = {
  id: string;
  version_number: number;
  status: "draft" | "published";
  published_at: string | null;
  created_at: string;
};

export type GraphSummaryOut = {
  id: string;
  title: string;
  status: "draft" | "published" | "archived";
  document_filename: string | null;
  draft_version_number: number | null;
  published_version_number: number | null;
  node_count: number;
  updated_at: string;
};

export type ConceptSummary = {
  id: string;
  kind: ConceptKind;
  title: string;
  parent_id: string | null;
  module_id: string | null;
  order_index: number;
};

export type ConceptRelation = {
  edge_id: string;
  edge_status: EdgeStatus;
  rationale: string;
  source_span: SourceSpan | null;
  concept: ConceptSummary;
};

export type ConceptDetail = {
  graph_id: string;
  graph_title: string;
  version: VersionOut;
  document: DocumentBrief | null;
  concept: NodeOut;
  module: ConceptSummary | null;
  module_concepts: ConceptSummary[];
  module_position: number;
  module_size: number;
  prerequisites: ConceptRelation[];
  dependents: ConceptRelation[];
  previous: ConceptSummary | null;
  next: ConceptSummary | null;
  graph_node_count: number;
};

export type GraphOut = {
  id: string;
  title: string;
  status: "draft" | "published" | "archived";
  document: DocumentBrief | null;
  published_version_number: number | null;
  version: VersionOut;
  nodes: NodeOut[];
  edges: EdgeOut[];
  validation: ValidationOut;
};

export type VideoClipStatus = "pending" | "queued" | "rendering" | "succeeded" | "failed";
export type VideoProjectStatus = "queued" | "generating" | "ready" | "partial" | "failed";

export type VideoClipOut = {
  id: string;
  position: number;
  title: string;
  objective: string;
  narration: string;
  visual_plan: string;
  duration_seconds: number;
  status: VideoClipStatus;
  error: string | null;
  playback_url: string | null;
  output_bytes: number | null;
  attempts: number;
  created_at: string;
  updated_at: string;
};

export type VideoProjectOut = {
  id: string;
  graph_id: string;
  graph_version_id: string;
  concept_id: string;
  concept_title: string;
  title: string;
  summary: string | null;
  status: VideoProjectStatus;
  error: string | null;
  plan_job_id: string | null;
  clips: VideoClipOut[];
  created_at: string;
  updated_at: string;
};

export type NodeUpdate = {
  kind?: ConceptKind;
  title?: string;
  description?: string;
  parent_id?: string | null;
  order_index?: number;
};

export type EdgeUpdate = {
  rationale?: string;
  confidence?: number;
  status?: "proposed" | "accepted";
};

type DetailObject = {
  message?: unknown;
  detail?: unknown;
  issues?: unknown;
  [key: string]: unknown;
};

function isRecord(value: unknown): value is DetailObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractIssues(value: unknown): ValidationIssue[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).flatMap((item) => {
    if (typeof item.code !== "string" || typeof item.path !== "string") return [];
    return [{ code: item.code, path: item.path, message: String(item.message ?? "") }];
  });
}

function messageFromDetail(status: number, detail: unknown): string {
  if (typeof detail === "string" && detail.trim()) return detail;
  if (isRecord(detail)) {
    if (typeof detail.message === "string" && detail.message.trim()) return detail.message;
    if (typeof detail.detail === "string" && detail.detail.trim()) return detail.detail;
    const issues = extractIssues(detail.issues);
    if (issues.length > 0) return issues[0].message || "Validation failed";
  }
  if (Array.isArray(detail)) {
    const messages = detail
      .filter(isRecord)
      .map((item) => String(item.msg ?? item.message ?? ""))
      .filter(Boolean);
    if (messages.length > 0) return messages.join("; ");
  }
  if (detail != null && typeof detail === "object") {
    try {
      return JSON.stringify(detail);
    } catch {
      // Fall through to the status-only message.
    }
  }
  return `API returned ${status}`;
}

/** A non-2xx response from the API, carrying the parsed `detail` payload. */
export class ApiError extends Error {
  readonly status: number;
  readonly detail: unknown;

  constructor(status: number, detail: unknown) {
    super(messageFromDetail(status, detail));
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }

  get issues(): ValidationIssue[] {
    if (isRecord(this.detail) && Array.isArray(this.detail.issues)) {
      return extractIssues(this.detail.issues);
    }
    return [];
  }
}

function detailFromText(text: string): unknown {
  if (!text) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    if (isRecord(parsed) && "detail" in parsed) return parsed.detail;
    return parsed;
  } catch {
    return text;
  }
}

async function parseOk<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError(response.status, "API returned invalid JSON");
  }
}

type RequestOptions = Omit<RequestInit, "credentials"> & { acceptStatuses?: number[] };

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { acceptStatuses = [], ...init } = options;
  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      ...init,
      credentials: "include",
      cache: "no-store",
    });
  } catch (error) {
    throw new ApiError(0, error instanceof Error ? error.message : "Network request failed");
  }
  if (!response.ok && !acceptStatuses.includes(response.status)) {
    const text = await response.text().catch(() => "");
    throw new ApiError(response.status, detailFromText(text));
  }
  return parseOk<T>(response);
}

function jsonBody(body: unknown): string {
  return JSON.stringify(body);
}

const JSON_HEADERS = { "Content-Type": "application/json" } as const;

export async function fetchHealth(signal?: AbortSignal): Promise<Health> {
  return request<Health>("/api/health", { signal, acceptStatuses: [503] });
}

export async function register(email: string, password: string): Promise<User> {
  return request<User>("/api/auth/register", {
    method: "POST",
    headers: JSON_HEADERS,
    body: jsonBody({ email, password }),
  });
}

export async function login(email: string, password: string): Promise<User> {
  return request<User>("/api/auth/login", {
    method: "POST",
    headers: JSON_HEADERS,
    body: jsonBody({ email, password }),
  });
}

export async function logout(): Promise<void> {
  await request<void>("/api/auth/logout", { method: "POST" });
}

export async function startDemo(): Promise<User> {
  return request<User>("/api/demo/start", { method: "POST" });
}

export async function resetDemo(): Promise<User> {
  return request<User>("/api/demo/reset", { method: "POST" });
}

export async function getMe(): Promise<User> {
  return request<User>("/api/auth/me");
}

export async function ingestText(title: string, text: string): Promise<DocumentOut> {
  return request<DocumentOut>("/api/syllabi/text", {
    method: "POST",
    headers: JSON_HEADERS,
    body: jsonBody({ title, text }),
  });
}

export async function ingestPdf(file: File, title?: string): Promise<DocumentOut> {
  const form = new FormData();
  form.append("file", file, file.name);
  if (title?.trim()) form.append("title", title.trim());
  return request<DocumentOut>("/api/syllabi/pdf", { method: "POST", body: form });
}

export async function listDocuments(): Promise<DocumentOut[]> {
  return request<DocumentOut[]>("/api/syllabi");
}

export async function generateGraph(documentId: string, title?: string | null): Promise<GenerateOut> {
  return request<GenerateOut>(`/api/syllabi/${encodeURIComponent(documentId)}/generate`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: jsonBody({ title: title ?? null }),
  });
}

export async function getJob(jobId: string): Promise<JobOut> {
  return request<JobOut>(`/api/jobs/${encodeURIComponent(jobId)}`);
}

export async function listGraphs(): Promise<GraphSummaryOut[]> {
  return request<GraphSummaryOut[]>("/api/graphs");
}

export async function getGraph(graphId: string): Promise<GraphOut> {
  return request<GraphOut>(`/api/graphs/${encodeURIComponent(graphId)}`);
}

export async function getPublishedGraph(graphId: string): Promise<GraphOut> {
  return request<GraphOut>(`/api/graphs/${encodeURIComponent(graphId)}/published`);
}

/**
 * Prefer the immutable published version, then fall back to the owner's draft.
 * This lets "Generate learning map" open a brand-new draft without publishing it.
 */
export async function getLearnableGraph(graphId: string): Promise<GraphOut> {
  try {
    return await getPublishedGraph(graphId);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return getGraph(graphId);
    throw error;
  }
}

export async function searchConcepts(
  graphId: string,
  options: { query?: string; moduleId?: string; limit?: number } = {},
): Promise<ConceptSummary[]> {
  const params = new URLSearchParams();
  if (options.query?.trim()) params.set("query", options.query.trim());
  if (options.moduleId) params.set("module_id", options.moduleId);
  if (options.limit) params.set("limit", String(options.limit));
  const query = params.toString();
  return request<ConceptSummary[]>(
    `/api/graphs/${encodeURIComponent(graphId)}/concepts${query ? `?${query}` : ""}`,
  );
}

export async function getConceptDetail(
  graphId: string,
  conceptId: string,
): Promise<ConceptDetail> {
  return request<ConceptDetail>(
    `/api/graphs/${encodeURIComponent(graphId)}/concepts/${encodeURIComponent(conceptId)}`,
  );
}

export async function validateGraph(graphId: string): Promise<ValidationOut> {
  return request<ValidationOut>(`/api/graphs/${encodeURIComponent(graphId)}/validate`, {
    method: "POST",
  });
}

export async function publishGraph(graphId: string): Promise<GraphOut> {
  return request<GraphOut>(`/api/graphs/${encodeURIComponent(graphId)}/publish`, {
    method: "POST",
  });
}

export async function createDraft(graphId: string): Promise<GraphOut> {
  return request<GraphOut>(`/api/graphs/${encodeURIComponent(graphId)}/draft`, {
    method: "POST",
  });
}

export async function updateNode(
  graphId: string,
  nodeId: string,
  changes: NodeUpdate,
): Promise<NodeOut> {
  return request<NodeOut>(
    `/api/graphs/${encodeURIComponent(graphId)}/nodes/${encodeURIComponent(nodeId)}`,
    {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: jsonBody(changes),
    },
  );
}

export async function updateEdge(
  graphId: string,
  edgeId: string,
  changes: EdgeUpdate,
): Promise<EdgeOut> {
  return request<EdgeOut>(
    `/api/graphs/${encodeURIComponent(graphId)}/edges/${encodeURIComponent(edgeId)}`,
    {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: jsonBody(changes),
    },
  );
}

export async function deleteEdge(graphId: string, edgeId: string): Promise<void> {
  await request<void>(
    `/api/graphs/${encodeURIComponent(graphId)}/edges/${encodeURIComponent(edgeId)}`,
    { method: "DELETE" },
  );
}

export async function getConceptVideo(
  graphId: string,
  conceptId: string,
): Promise<VideoProjectOut> {
  return request<VideoProjectOut>(
    `/api/graphs/${encodeURIComponent(graphId)}/concepts/${encodeURIComponent(conceptId)}/video`,
  );
}

export async function generateConceptVideo(
  graphId: string,
  conceptId: string,
): Promise<VideoProjectOut> {
  return request<VideoProjectOut>(
    `/api/graphs/${encodeURIComponent(graphId)}/concepts/${encodeURIComponent(conceptId)}/video`,
    { method: "POST" },
  );
}

export async function getVideo(projectId: string): Promise<VideoProjectOut> {
  return request<VideoProjectOut>(`/api/videos/${encodeURIComponent(projectId)}`);
}

export async function retryVideoClip(
  projectId: string,
  clipId: string,
): Promise<VideoProjectOut> {
  return request<VideoProjectOut>(
    `/api/videos/${encodeURIComponent(projectId)}/clips/${encodeURIComponent(clipId)}/retry`,
    { method: "POST" },
  );
}

export async function regenerateVideo(projectId: string): Promise<VideoProjectOut> {
  return request<VideoProjectOut>(`/api/videos/${encodeURIComponent(projectId)}/regenerate`, {
    method: "POST",
  });
}

/** Absolute URL for an authenticated clip stream; the session cookie is sent by the player. */
export function videoPlaybackUrl(playbackPath: string): string {
  return apiUrl(playbackPath);
}

/** Failed generation jobs store a JSON string with code/message/issues. */
export function parseJobError(error: string | null | undefined): {
  message: string;
  issues: ValidationIssue[];
} {
  if (!error) return { message: "Generation failed without an error message.", issues: [] };
  try {
    const parsed: unknown = JSON.parse(error);
    if (isRecord(parsed)) {
      const issues = extractIssues(parsed.issues);
      const message =
        typeof parsed.message === "string" && parsed.message.trim()
          ? parsed.message
          : issues[0]?.message ??
            (typeof parsed.code === "string" ? parsed.code : error);
      return { message, issues };
    }
  } catch {
    // Plain-text job errors are common; show them verbatim.
  }
  return { message: error, issues: [] };
}
