"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Compass, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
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

  if (!authReady) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-center justify-center px-5">
        <span className="size-8 animate-spin rounded-full border-2 border-border border-t-primary" />
        <p className="mt-4 text-sm text-muted-foreground">Loading your maps…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto w-full max-w-md px-5 pb-20 pt-14 sm:pt-20">
        <div className="text-center">
          <h1 className="text-3xl font-semibold tracking-tight">Your learning maps</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Sign in to see the maps you have generated.
          </p>
        </div>
        <div className="mt-8">
          <AuthCard
            user={null}
            onAuthenticated={(current) => {
              notifyAuthChanged(current);
              setUser(current);
              void load();
            }}
          />
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-5 pb-20 pt-12 sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Your learning maps</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Pick up where you left off, or generate a new map from a syllabus.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={loading ? "size-3.5 animate-spin" : "size-3.5"} aria-hidden />
            Refresh
          </Button>
          <Link
            href="/studio"
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            New map <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      </header>

      {error ? (
        <p role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      {graphs.length === 0 && !loading ? (
        <div className="mt-12 rounded-2xl border border-dashed border-border bg-card/60 p-10 text-center">
          <Compass aria-hidden className="mx-auto size-7 text-muted-foreground" />
          <p className="mt-3 text-sm font-medium">No learning maps yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Paste a syllabus to create your first one.
          </p>
          <Link
            href="/studio"
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Create a learning map <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      ) : (
        <ul className="mt-8 space-y-2">
          {graphs.map((graph) => (
            <li key={graph.id}>
              <Link
                href={`/graphs/${encodeURIComponent(graph.id)}`}
                className="group flex items-center gap-4 rounded-2xl border border-border bg-card px-5 py-4 transition-colors hover:border-primary/40"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
                  <Compass className="size-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium text-foreground">{graph.title}</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {graph.published_version_number != null ? "Published" : "Draft"}
                    </span>
                  </span>
                  <span className="mt-1 block truncate text-xs text-muted-foreground">
                    {graph.node_count} items
                    {graph.document_filename ? ` · ${graph.document_filename}` : ""}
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
      )}
    </main>
  );
}
