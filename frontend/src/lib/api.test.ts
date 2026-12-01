import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  API_URL,
  ApiError,
  apiUrl,
  deleteEdge,
  fetchHealth,
  generateConceptVideo,
  generateGraph,
  getConceptDetail,
  getConceptVideo,
  getJob,
  getPublishedGraph,
  getVideo,
  ingestPdf,
  ingestText,
  login,
  logout,
  parseJobError,
  regenerateVideo,
  register,
  retryVideoClip,
  searchConcepts,
  updateEdge,
  updateNode,
  videoPlaybackUrl,
  type JobOut,
} from "./api";

function response(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body)),
  } as Response;
}

describe("api client", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("builds URLs from the configured API base", () => {
    expect(apiUrl("/api/auth/me")).toBe(`${API_URL}/api/auth/me`);
    expect(apiUrl("api/jobs/abc")).toBe(`${API_URL}/api/jobs/abc`);
  });

  it("posts JSON credentials for registration and login", async () => {
    fetchMock.mockResolvedValueOnce(response({ id: "u1", email: "a@example.test", created_at: "now" }, 201));

    await register("A@Example.test", "long-password");

    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "A@Example.test", password: "long-password" }),
      credentials: "include",
      cache: "no-store",
    });

    fetchMock.mockResolvedValueOnce(response({ id: "u1", email: "a@example.test", created_at: "now" }));
    await login("a@example.test", "long-password");
    expect(fetchMock.mock.calls[1]?.[0]).toBe(`${API_URL}/api/auth/login`);
  });

  it("uses multipart form fields for PDF upload", async () => {
    fetchMock.mockResolvedValueOnce(response({ id: "d1" }, 201));
    const file = new File(["%PDF-1.4 test"], "syllabus.pdf", { type: "application/pdf" });

    await ingestPdf(file, "  My syllabus  ");

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    const form = init.body as FormData;
    expect(form.get("title")).toBe("My syllabus");
    expect((form.get("file") as File).name).toBe("syllabus.pdf");
  });

  it("encodes ids in generated job, graph, and edit URLs", async () => {
    fetchMock.mockResolvedValueOnce(response({ job_id: "j1", status: "queued" }, 202));
    await generateGraph("doc/1", null);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${API_URL}/api/syllabi/doc%2F1/generate`);
    expect(JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual({
      title: null,
    });

    fetchMock.mockResolvedValueOnce(response({ id: "n1" }));
    await updateNode("graph/1", "node 1", { title: "Reviewed" });
    expect(fetchMock.mock.calls[1]?.[0]).toBe(`${API_URL}/api/graphs/graph%2F1/nodes/node%201`);

    fetchMock.mockResolvedValueOnce(response({ id: "e1" }));
    await updateEdge("g1", "e1", { status: "accepted" });
    expect(fetchMock.mock.calls[2]?.[0]).toBe(`${API_URL}/api/graphs/g1/edges/e1`);
  });

  it("loads published graph, concept detail, and bounded search with encoded ids", async () => {
    fetchMock.mockResolvedValueOnce(response({ id: "g/1", version: { status: "published" } }));
    await getPublishedGraph("g/1");
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${API_URL}/api/graphs/g%2F1/published`);

    fetchMock.mockResolvedValueOnce(response({ graph_id: "g1", concept: { id: "c/1" } }));
    await getConceptDetail("g1", "c/1");
    expect(fetchMock.mock.calls[1]?.[0]).toBe(`${API_URL}/api/graphs/g1/concepts/c%2F1`);

    fetchMock.mockResolvedValueOnce(response([{ id: "n1" }]));
    await searchConcepts("g/1", { query: "  QUADRATIC  ", moduleId: "m/1", limit: 10 });
    const url = new URL(String(fetchMock.mock.calls[2]?.[0]));
    expect(url.pathname).toBe("/api/graphs/g%2F1/concepts");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      query: "QUADRATIC",
      module_id: "m/1",
      limit: "10",
    });
  });

  it("loads, generates, retries, and regenerates concept videos", async () => {
    fetchMock.mockResolvedValueOnce(response({ id: "v1", status: "ready", clips: [] }));
    await expect(getConceptVideo("g/1", "c 1")).resolves.toMatchObject({ id: "v1" });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `${API_URL}/api/graphs/g%2F1/concepts/c%201/video`,
    );
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      credentials: "include",
      cache: "no-store",
    });

    fetchMock.mockResolvedValueOnce(response({ id: "v1", status: "queued", clips: [] }, 202));
    await generateConceptVideo("g1", "c1");
    expect(fetchMock.mock.calls[1]?.[0]).toBe(`${API_URL}/api/graphs/g1/concepts/c1/video`);
    expect((fetchMock.mock.calls[1]?.[1] as RequestInit).method).toBe("POST");

    fetchMock.mockResolvedValueOnce(response({ id: "v1", status: "generating", clips: [] }));
    await getVideo("v/1");
    expect(fetchMock.mock.calls[2]?.[0]).toBe(`${API_URL}/api/videos/v%2F1`);

    fetchMock.mockResolvedValueOnce(response({ id: "v1", status: "generating", clips: [] }, 202));
    await retryVideoClip("v1", "c/1");
    expect(fetchMock.mock.calls[3]?.[0]).toBe(`${API_URL}/api/videos/v1/clips/c%2F1/retry`);

    fetchMock.mockResolvedValueOnce(response({ id: "v2", status: "queued", clips: [] }, 202));
    await regenerateVideo("v1");
    expect(fetchMock.mock.calls[4]?.[0]).toBe(`${API_URL}/api/videos/v1/regenerate`);

    expect(videoPlaybackUrl("/api/videos/v1/clips/c1/file")).toBe(
      `${API_URL}/api/videos/v1/clips/c1/file`,
    );
  });

  it("sends credentials on reads and returns a 204 as undefined", async () => {
    fetchMock.mockResolvedValueOnce(response({ id: "j1", status: "succeeded" }));
    const job = (await getJob("j1")) as JobOut;
    expect(job.status).toBe("succeeded");
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ credentials: "include", cache: "no-store" });

    fetchMock.mockResolvedValueOnce(response(undefined, 204));
    await expect(logout()).resolves.toBeUndefined();
    fetchMock.mockResolvedValueOnce(response(undefined, 204));
    await expect(deleteEdge("g1", "e1")).resolves.toBeUndefined();
  });

  it("raises a typed ApiError with parsed detail and validation issues", async () => {
    fetchMock.mockResolvedValueOnce(
      response(
        {
          detail: {
            message: "Graph validation failed",
            issues: [{ code: "unreviewed_prerequisite", path: "prerequisites", message: "Review the edge" }],
          },
        },
        422,
      ),
    );

    const error = await ingestText("Title", "body").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 422, message: "Graph validation failed" });
    expect((error as ApiError).issues).toEqual([
      { code: "unreviewed_prerequisite", path: "prerequisites", message: "Review the edge" },
    ]);
  });

  it("parses FastAPI string details and plain-text errors safely", async () => {
    fetchMock.mockResolvedValueOnce(response({ detail: "Invalid email or password" }, 401));
    await expect(login("a@example.test", "bad")).rejects.toMatchObject({
      status: 401,
      message: "Invalid email or password",
    });

    fetchMock.mockResolvedValueOnce(response("Service unavailable", 503));
    await expect(ingestText("Title", "body")).rejects.toMatchObject({
      status: 503,
      message: "Service unavailable",
    });

    fetchMock.mockResolvedValueOnce(response("<html>not json</html>", 500));
    const error = await fetchHealth().catch((caught: unknown) => caught);
    expect(error).toMatchObject({ status: 500, message: "<html>not json</html>" });
  });

  it("rejects invalid success JSON without throwing a SyntaxError", async () => {
    fetchMock.mockResolvedValueOnce(response("not-json"));
    const error = await fetchHealth().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 200, message: "API returned invalid JSON" });
  });

  it("accepts a degraded health response", async () => {
    fetchMock.mockResolvedValueOnce(response({ status: "degraded", llm_provider: "fake" }, 503));
    await expect(fetchHealth()).resolves.toMatchObject({ status: "degraded" });
  });

  it("parses structured errors from failed generation jobs", () => {
    expect(
      parseJobError(
        JSON.stringify({
          code: "graph_validation_failed",
          message: "Graph validation failed",
          issues: [{ code: "html_content", path: "concepts.a.title", message: "HTML tags are not allowed." }],
        }),
      ),
    ).toEqual({
      message: "Graph validation failed",
      issues: [{ code: "html_content", path: "concepts.a.title", message: "HTML tags are not allowed." }],
    });
    expect(parseJobError("TimeoutError: too slow")).toEqual({
      message: "TimeoutError: too slow",
      issues: [],
    });
  });
});
