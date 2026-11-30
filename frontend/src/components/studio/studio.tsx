"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Compass, RotateCcw, Sparkles } from "lucide-react";

import {
  ApiError,
  generateGraph,
  getJob,
  getMe,
  ingestPdf,
  ingestText,
  listGraphs,
  parseJobError,
  type GraphSummaryOut,
  type User,
} from "@/lib/api";
import { notifyAuthChanged, subscribeAuthChanged } from "@/lib/auth-events";
import { AuthCard } from "./auth-card";
import { LearningStarter, type StarterInput } from "./learning-starter";
import { describeError, type JobFailure } from "./types";

const POLL_DELAY_MS = 500;
const MAX_POLLS = 120;

type Stage = "reading" | "generating" | null;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function Studio() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<Stage>(null);
  const [maps, setMaps] = useState<GraphSummaryOut[]>([]);
  const [failure, setFailure] = useState<JobFailure | null>(null);
  const pollToken = useRef(0);

  const refreshMaps = useCallback(async () => {
    setMaps(await listGraphs());
  }, []);

  useEffect(() => {
    let active = true;
    getMe()
      .then((current) => {
        if (!active) return;
        setUser(current);
        return refreshMaps().catch((caught: unknown) => {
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
  }, [refreshMaps]);

  useEffect(
    () =>
      subscribeAuthChanged((current) => {
        setUser(current);
        setLoadError(null);
        setFailure(null);
        pollToken.current += 1;
        if (current) {
          void refreshMaps().catch((caught: unknown) => setLoadError(describeError(caught)));
        } else {
          setMaps([]);
        }
      }),
    [refreshMaps],
  );

  function resetToSignedOut() {
    pollToken.current += 1;
    setUser(null);
    notifyAuthChanged(null);
    setMaps([]);
    setBusy(false);
    setStage(null);
    setFailure(null);
  }

  function handleAuthenticated(current: User) {
    setUser(current);
    notifyAuthChanged(current);
    setLoadError(null);
    setFailure(null);
    void refreshMaps().catch((caught: unknown) => setLoadError(describeError(caught)));
  }

  async function handleGenerate(input: StarterInput) {
    const token = ++pollToken.current;
    setBusy(true);
    setFailure(null);
    setStage("reading");
    try {
      const document =
        input.mode === "text"
          ? await ingestText(input.title || "Untitled syllabus", input.text)
          : await ingestPdf(input.file as File, input.title || undefined);
      if (token !== pollToken.current) return;

      setStage("generating");
      const queued = await generateGraph(document.id, input.title || null);
      if (token !== pollToken.current) return;

      for (let attempt = 0; attempt < MAX_POLLS; attempt += 1) {
        await wait(POLL_DELAY_MS);
        if (token !== pollToken.current) return;
        const job = await getJob(queued.job_id);
        if (token !== pollToken.current) return;

        if (job.status === "succeeded") {
          await refreshMaps().catch(() => undefined);
          const graphId = job.result?.graph_id;
          if (graphId) {
            router.push(`/graphs/${encodeURIComponent(graphId)}`);
          } else {
            setFailure({ message: "The graph finished without an id. Open My maps to continue.", issues: [] });
          }
          return;
        }
        if (job.status === "failed") {
          setFailure(parseJobError(job.error));
          return;
        }
      }
      setFailure({
        message: "The map is taking longer than expected. It may still finish; check My maps in a moment.",
        issues: [],
      });
    } catch (caught) {
      if (token !== pollToken.current) return;
      if (caught instanceof ApiError && caught.status === 401) {
        resetToSignedOut();
        setLoadError("Session expired. Sign in again.");
        return;
      }
      setFailure({
        message: describeError(caught),
        issues: caught instanceof ApiError ? caught.issues : [],
      });
    } finally {
      if (token === pollToken.current) {
        setBusy(false);
        setStage(null);
      }
    }
  }

  if (!authReady) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-center justify-center px-5">
        <span className="size-8 animate-spin rounded-full border-2 border-border border-t-primary" />
        <p className="mt-4 text-sm text-muted-foreground">Checking your workspace…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto w-full max-w-md px-5 pb-20 pt-14 sm:pt-20">
        <div className="text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
            <Compass className="size-6" aria-hidden />
          </span>
          <h1 className="mt-5 text-4xl font-semibold tracking-tight">What do you want to learn?</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Paste a syllabus, generate a visual learning map, and work through it one concept at a
            time. Sign in to save your maps.
          </p>
        </div>
        {loadError ? (
          <p role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {loadError}
          </p>
        ) : null}
        <div className="mt-8">
          <AuthCard user={null} onAuthenticated={handleAuthenticated} />
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-5 pb-24 pt-12 sm:pt-16">
      <header className="text-center">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-primary">
          Your learning space
        </p>
        <h1 className="mt-3 text-balance text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
          What do you want to learn?
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">
          Paste a syllabus or upload a PDF. AceFlow turns it into a visual roadmap you can click
          through, one concept at a time.
        </p>
        {user.is_demo ? (
          <p className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-accent/20 bg-accent/5 px-3 py-1 text-[11px] text-accent">
            <RotateCcw className="size-3" aria-hidden />
            Demo session active. Changes stay until you reset the demo.
          </p>
        ) : null}
      </header>

      {loadError ? (
        <p role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {loadError}
        </p>
      ) : null}

      <div className="mt-9">
        <LearningStarter busy={busy} failure={failure} onGenerate={(input) => void handleGenerate(input)} />
      </div>

      {busy ? (
        <div
          aria-live="polite"
          className="mt-5 flex items-start gap-4 rounded-2xl border border-border bg-card p-5"
        >
          <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
            <Sparkles className="size-4 animate-pulse" aria-hidden />
          </span>
          <div>
            <p className="text-sm font-medium text-foreground">
              {stage === "reading" ? "Reading your syllabus…" : "Building your learning map…"}
            </p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {stage === "reading"
                ? "Extracting the text so AceFlow can find the structure."
                : "Finding concepts and working out what should come before what. This usually takes a few seconds."}
            </p>
          </div>
        </div>
      ) : null}

      {maps.length > 0 ? (
        <section className="mt-12" aria-labelledby="continue-learning">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="continue-learning" className="text-lg font-semibold tracking-tight">
              Continue learning
            </h2>
            <Link href="/graphs" className="text-xs font-medium text-primary hover:underline">
              All maps
            </Link>
          </div>
          <ul className="mt-4 space-y-2">
            {maps.slice(0, 5).map((map) => (
              <li key={map.id}>
                <Link
                  href={`/graphs/${encodeURIComponent(map.id)}`}
                  className="group flex items-center gap-4 rounded-xl border border-border bg-card px-4 py-3.5 transition-colors hover:border-primary/40"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                    <Compass className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">
                      {map.title}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {map.node_count} items
                      {map.document_filename ? ` · ${map.document_filename}` : ""}
                      {" · "}
                      {map.published_version_number != null ? "Published" : "Draft"}
                    </span>
                  </span>
                  <ArrowRight
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
