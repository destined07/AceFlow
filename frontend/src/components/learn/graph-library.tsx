"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, GitBranch, RefreshCw } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { AuthCard } from "@/components/studio/auth-card";
import { describeError } from "@/components/studio/types";
import { ApiError, getMe, listGraphs, type GraphSummaryOut, type User } from "@/lib/api";
import { notifyAuthChanged, subscribeAuthChanged } from "@/lib/auth-events";

export function GraphLibrary() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [graphs, setGraphs] = useState<GraphSummaryOut[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const published = graphs.filter((graph) => graph.published_version_number != null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setGraphs(await listGraphs());
    } catch (caught: unknown) {
      if (caught instanceof ApiError && caught.status === 401) {
        setUser(null);
        notifyAuthChanged(null);
        setGraphs([]);
        return;
      }
      setError(describeError(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getMe()
      .then((current) => {
        if (!active) return;
        setUser(current);
        if (current) void load();
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, [load]);

  useEffect(
    () =>
      subscribeAuthChanged((current) => {
        setUser(current);
        setError(null);
        setGraphs([]);
        if (current) void load();
      }),
    [load],
  );

  return (
    <div className="mx-auto w-full max-w-[1200px] px-5 pb-16 pt-6 sm:px-8">
      <section className="mt-10 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">
            Phase 2 · learning workspace
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Published graphs</h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-muted-foreground">
            Open a published syllabus to explore its hierarchy, search for a concept, and follow
            prerequisite links. Only immutable published versions appear here; drafts stay in the
            studio.
          </p>

          {!authReady ? (
            <p className="mt-8 text-sm text-muted-foreground">Checking the existing session…</p>
          ) : null}

          {user ? (
            <div className="mt-8">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold">Your published graphs</h2>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void load()}
                  disabled={loading}
                >
                  <RefreshCw className={loading ? "size-3.5 animate-spin" : "size-3.5"} />
                  Refresh
                </Button>
              </div>

              {error ? (
                <p role="alert" className="mt-4 rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700">
                  {error}
                </p>
              ) : null}

              {published.length === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-border bg-card/40 p-8 text-center">
                  <GitBranch aria-hidden className="mx-auto size-6 text-muted-foreground" />
                  <p className="mt-3 text-sm text-muted-foreground">
                    {loading
                      ? "Loading published graphs…"
                      : "No published graphs yet. Publish a reviewed graph in the studio."}
                  </p>
                  <Link
                    href="/studio"
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                      className: "mt-4",
                    })}
                  >
                    Open the studio <ArrowRight className="size-3.5" />
                  </Link>
                </div>
              ) : (
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {published.map((graph) => (
                    <li key={graph.id}>
                      <Link
                        href={`/graphs/${encodeURIComponent(graph.id)}`}
                        className="group block rounded-xl border border-border bg-card/70 p-5 transition-colors hover:border-primary/40 hover:bg-card"
                      >
                        <span className="flex items-start justify-between gap-3">
                          <span className="min-w-0 truncate text-sm font-medium">{graph.title}</span>
                          <ArrowRight
                            aria-hidden
                            className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                          />
                        </span>
                        <span className="mt-2 block font-mono text-[10px] uppercase tracking-[0.14em] text-primary">
                          published v{graph.published_version_number}
                        </span>
                        <span className="mt-2 block text-xs text-muted-foreground">
                          {graph.node_count} concepts · {graph.document_filename ?? "no document"}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <p className="mt-8 rounded-lg border border-border bg-card/60 p-4 text-sm text-muted-foreground">
              Sign in to open your published graphs.
            </p>
          )}
        </div>

        <AuthCard
          user={user}
          onAuthenticated={(current) => {
            notifyAuthChanged(current);
            setUser(current);
            setError(null);
            void load();
          }}
        />
      </section>
    </div>
  );
}
