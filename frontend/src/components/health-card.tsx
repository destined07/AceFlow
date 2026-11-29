"use client";

import { useEffect, useState } from "react";

import { fetchHealth, type Health } from "@/lib/api";

type State =
  | { kind: "loading" }
  | { kind: "ok"; health: Health }
  | { kind: "error"; message: string };

export function HealthCard() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 4000);

    fetchHealth(controller.signal)
      .then((health) => {
        if (active) setState({ kind: "ok", health });
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message =
          error instanceof DOMException && error.name === "AbortError"
            ? "Timed out after 4s"
            : error instanceof Error
              ? error.message
              : "Request failed";
        setState({ kind: "error", message });
      })
      .finally(() => window.clearTimeout(timeout));

    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  return (
    <div className="rounded-lg border border-border bg-black/20 p-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <span
            className={`size-2 rounded-full ${
              state.kind === "ok" && state.health.status === "ok"
                ? "bg-primary"
                : state.kind === "loading"
                  ? "animate-soft-pulse bg-accent"
                  : "bg-amber-400"
            }`}
          />
          <span className="text-sm font-medium">
            {state.kind === "loading"
              ? "Checking the running API"
              : state.kind === "ok"
                ? state.health.status === "ok"
                  ? "API healthy"
                  : "API degraded"
                : "API not reachable"}
          </span>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
          runtime
        </span>
      </div>

      {state.kind === "loading" ? (
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          Waiting for /api/health. No placeholder status is shown.
        </p>
      ) : null}

      {state.kind === "error" ? (
        <div className="mt-3 space-y-1">
          <p className="text-xs leading-5 text-muted-foreground">
            {state.message}. Start the API with{" "}
            <code className="font-mono text-foreground">make dev</code>.
          </p>
        </div>
      ) : null}

      {state.kind === "ok" ? (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
          <div>
            <dt className="text-muted-foreground">Database</dt>
            <dd className="font-mono text-foreground">{state.health.database}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">LLM</dt>
            <dd className="font-mono text-foreground">{state.health.llm_provider}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Phase</dt>
            <dd className="font-mono text-foreground">{state.health.phase}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Version</dt>
            <dd className="font-mono text-foreground">{state.health.version}</dd>
          </div>
        </dl>
      ) : null}
    </div>
  );
}
