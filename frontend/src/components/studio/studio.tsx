"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

import {
  ApiError,
  generateGraph,
  getGraph,
  getJob,
  getMe,
  listDocuments,
  listGraphs,
  parseJobError,
  type DocumentOut,
  type GraphOut,
  type GraphSummaryOut,
  type User,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { AuthCard } from "./auth-card";
import { GraphCanvas } from "./graph-canvas";
import { Inspector } from "./inspector";
import { SyllabusInput } from "./syllabus-input";
import { ValidationPanel } from "./validation-panel";
import { describeError, type JobFailure, type JobView } from "./types";

const POLL_DELAY_MS = 500;
const MAX_POLLS = 120;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function Studio() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [documents, setDocuments] = useState<DocumentOut[]>([]);
  const [graphs, setGraphs] = useState<GraphSummaryOut[]>([]);
  const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(null);
  const [selectedGraphId, setSelectedGraphId] = useState<string | null>(null);
  const [graph, setGraph] = useState<GraphOut | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [job, setJob] = useState<JobView | null>(null);
  const [jobFailure, setJobFailure] = useState<JobFailure | null>(null);
  const pollToken = useRef(0);

  const refreshWorkspace = useCallback(async () => {
    const [nextDocuments, nextGraphs] = await Promise.all([listDocuments(), listGraphs()]);
    setDocuments(nextDocuments);
    setGraphs(nextGraphs);
    setSelectedDocumentId((current) => current ?? nextDocuments[0]?.id ?? null);
    setSelectedGraphId((current) => current ?? nextGraphs[0]?.id ?? null);
  }, []);

  useEffect(() => {
    let active = true;
    getMe()
      .then((current) => {
        if (!active) return;
        setUser(current);
        return refreshWorkspace().catch((caught: unknown) => {
          if (active) setLoadError(describeError(caught));
        });
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });

    return () => {
      active = false;
      pollToken.current += 1;
    };
  }, [refreshWorkspace]);

  const graphIdToLoad = user ? selectedGraphId : null;

  useEffect(() => {
    if (!graphIdToLoad) return;
    let active = true;
    getGraph(graphIdToLoad)
      .then((loaded) => {
        if (active) setGraph(loaded);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        if (caught instanceof ApiError && caught.status === 401) {
          setUser(null);
          resetWorkspace();
          setLoadError("Session expired. Sign in again.");
        } else {
          setLoadError(describeError(caught));
        }
      });
    return () => {
      active = false;
    };
  }, [graphIdToLoad]);

  function resetWorkspace() {
    pollToken.current += 1;
    setDocuments([]);
    setGraphs([]);
    setGraph(null);
    setSelectedDocumentId(null);
    setSelectedGraphId(null);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setJob(null);
    setJobFailure(null);
    setNotice(null);
  }

  function handleAuthenticated(current: User) {
    setUser(current);
    setLoadError(null);
    void refreshWorkspace().catch((caught: unknown) => setLoadError(describeError(caught)));
  }

  function handleSignedOut() {
    setUser(null);
    resetWorkspace();
    setNotice("Signed out. The session cookie was revoked.");
  }

  async function handleGenerate(documentId: string, title: string) {
    const token = ++pollToken.current;
    setBusy(true);
    setJobFailure(null);
    setNotice(null);
    try {
      const queued = await generateGraph(documentId, title || null);
      if (token !== pollToken.current) return;
      setJob({
        id: queued.job_id,
        status: "queued",
        attempts: 0,
        error: null,
        result: null,
      });

      for (let attempt = 0; attempt < MAX_POLLS; attempt += 1) {
        await wait(POLL_DELAY_MS);
        if (token !== pollToken.current) return;
        const status = await getJob(queued.job_id);
        if (token !== pollToken.current) return;
        setJob(status);

        if (status.status === "succeeded") {
          await refreshWorkspace();
          if (status.result?.graph_id) setSelectedGraphId(status.result.graph_id);
          setNotice("Graph generated as a proposal. Review prerequisites before publishing.");
          return;
        }
        if (status.status === "failed") {
          setJobFailure(parseJobError(status.error));
          return;
        }
      }
      setJobFailure({
        message: `Generation was still running after ${MAX_POLLS} status checks. Refresh the graph list later.`,
        issues: [],
      });
    } catch (caught) {
      if (token !== pollToken.current) return;
      if (caught instanceof ApiError && caught.status === 401) {
        setUser(null);
        resetWorkspace();
        setLoadError("Session expired. Sign in again.");
        return;
      }
      setJobFailure({
        message: describeError(caught),
        issues: caught instanceof ApiError ? caught.issues : [],
      });
    } finally {
      if (token === pollToken.current) setBusy(false);
    }
  }

  async function handleGraphChange(updated?: GraphOut) {
    if (updated) {
      setGraph(updated);
    } else if (selectedGraphId) {
      setGraph(await getGraph(selectedGraphId));
    }
    await refreshWorkspace();
    setNotice("Graph updated.");
  }

  const readOnly = !graph || graph.version.status === "published" || graph.status !== "draft";

  return (
    <div className="mx-auto w-full max-w-[1600px] px-5 pb-16 pt-6 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl border border-primary/30 bg-primary/10 font-mono text-lg font-semibold text-primary">
            A
          </span>
          <span>
            <span className="block text-base font-semibold tracking-tight">AceFlow</span>
            <span className="block text-xs text-muted-foreground">Plan, Visualise, and Ace.</span>
          </span>
        </Link>
        <nav className="flex items-center gap-1 rounded-full border border-border bg-card/70 p-1 text-xs text-muted-foreground">
          <Link href="/" className="px-3 py-1.5 hover:text-foreground">
            Overview
          </Link>
          <span className="rounded-full bg-muted px-3 py-1.5 text-foreground">Studio</span>
          <Link href="/graphs" className="px-3 py-1.5 hover:text-foreground">
            Graph pages
          </Link>
          <span className="px-3 py-1.5" title="Phase 3 — not implemented">
            Practice
          </span>
        </nav>
      </header>

      <div className="mt-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-primary">
            Phase 1 · syllabus → graph
          </div>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">
            Ingest a syllabus, generate a prerequisite-aware graph, review the model proposal, then
            publish a validated version. Quizzes, tutoring, and mastery are not part of this phase.
          </p>
        </div>
        <p className="max-w-sm rounded-lg border border-accent/30 bg-accent/5 p-3 text-xs leading-5 text-accent">
          Model output is a proposal requiring review. Every generated node and prerequisite comes
          from untrusted data — check its provenance before accepting or publishing.
        </p>
      </div>

      {loadError ? (
        <p role="alert" className="mt-4 rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
          {loadError}
        </p>
      ) : null}
      {notice ? (
        <p className="mt-4 rounded-md border border-primary/25 bg-primary/5 p-3 text-xs text-primary">
          {notice}
        </p>
      ) : null}
      {!authReady ? (
        <p className="mt-4 text-xs text-muted-foreground">Checking the existing session…</p>
      ) : null}

      <div className="mt-6 grid items-start gap-5 xl:grid-cols-[320px_minmax(0,1fr)_330px]">
        <div className="space-y-5">
          <AuthCard user={user} onAuthenticated={handleAuthenticated} onSignedOut={handleSignedOut} />
          <SyllabusInput
            documents={documents}
            selectedDocumentId={selectedDocumentId}
            onSelectDocument={setSelectedDocumentId}
            onIngested={(document) => {
              setDocuments((current) => [document, ...current]);
              setSelectedDocumentId(document.id);
            }}
            onGenerate={(documentId, title) => void handleGenerate(documentId, title)}
            job={job}
            jobFailure={jobFailure}
            disabled={!user}
            busy={busy}
          />
        </div>

        <div className="min-w-0 space-y-5">
          <section className="rounded-xl border border-border bg-card/70 p-5" aria-label="Graph list">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">03 · graphs</p>
                <h2 className="mt-1 text-lg font-semibold tracking-tight">Generated graphs</h2>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={!user || busy}
                onClick={() => void refreshWorkspace().catch((caught: unknown) => setLoadError(describeError(caught)))}
              >
                Refresh list
              </Button>
            </div>
            {graphs.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-border bg-black/10 p-4 text-xs text-muted-foreground">
                No graphs yet. Ingest a syllabus and generate one.
              </p>
            ) : (
              <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                {graphs.map((summary) => (
                  <li key={summary.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedGraphId(summary.id);
                        setGraph(null);
                        setSelectedNodeId(null);
                        setSelectedEdgeId(null);
                      }}
                      className={`w-full rounded-lg border p-3 text-left transition-colors ${
                        summary.id === selectedGraphId
                          ? "border-primary/50 bg-primary/10"
                          : "border-border bg-black/15 hover:border-primary/25"
                      }`}
                    >
                      <span className="block truncate text-sm font-medium">{summary.title}</span>
                      <span className="mt-1 block font-mono text-[10px] uppercase text-muted-foreground">
                        {summary.status} · v{summary.draft_version_number ?? summary.published_version_number ?? "?"}
                      </span>
                      <span className="mt-1 block text-[11px] text-muted-foreground">
                        {summary.node_count} nodes · {summary.document_filename ?? "no document"}
                      </span>
                    </button>
                    {summary.published_version_number != null ? (
                      <Link
                        href={`/graphs/${encodeURIComponent(summary.id)}`}
                        aria-label={`Explore published graph ${summary.title}`}
                        className="mt-2 flex items-center justify-between rounded-md border border-primary/20 bg-primary/5 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-primary transition-colors hover:border-primary/40"
                      >
                        Explore published v{summary.published_version_number}
                        <span aria-hidden>→</span>
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {graph ? (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-2xl font-semibold tracking-tight">{graph.title}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {graph.document?.filename ?? "No source document"} ·{" "}
                    {graph.document?.page_count ?? 0} page(s)
                  </p>
                </div>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                  {graph.version.status} v{graph.version.version_number}
                </span>
              </div>
              <GraphCanvas
                graph={graph}
                selectedNodeId={selectedNodeId}
                selectedEdgeId={selectedEdgeId}
                onSelectNode={(id) => {
                  setSelectedNodeId(id);
                  setSelectedEdgeId(null);
                }}
                onSelectEdge={(id) => {
                  setSelectedEdgeId(id);
                  setSelectedNodeId(null);
                }}
              />
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-border bg-card/40 p-10 text-center text-sm text-muted-foreground">
              {user ? "Select or generate a graph to see its canvas." : "Sign in to view your graphs."}
            </div>
          )}
        </div>

        <div className="space-y-5">
          {graph ? (
            <>
              <Inspector
                key={`${selectedNodeId ?? "node"}:${selectedEdgeId ?? "edge"}`}
                graph={graph}
                selectedNodeId={selectedNodeId}
                selectedEdgeId={selectedEdgeId}
                onSelectEdge={(id) => {
                  setSelectedEdgeId(id);
                  setSelectedNodeId(null);
                }}
                onGraphChanged={() => void handleGraphChange().catch((caught: unknown) => setLoadError(describeError(caught)))}
                readOnly={readOnly}
                busy={busy}
              />
              <ValidationPanel
                graph={graph}
                onGraphChanged={(updated) => void handleGraphChange(updated).catch((caught: unknown) => setLoadError(describeError(caught)))}
                busy={busy}
              />
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-border bg-card/40 p-6 text-center text-xs text-muted-foreground">
              Inspection, validation, and publishing appear when a graph is selected.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
