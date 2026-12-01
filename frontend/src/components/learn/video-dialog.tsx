"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Film,
  ListVideo,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  ApiError,
  generateConceptVideo,
  getConceptVideo,
  getVideo,
  regenerateVideo,
  retryVideoClip,
  videoPlaybackUrl,
  type VideoClipOut,
  type VideoProjectOut,
} from "@/lib/api";
import { cn } from "@/lib/utils";

type Props = {
  graphId: string;
  conceptId: string;
  title: string;
  onClose: () => void;
};

const POLL_MS = 1500;

const clipStatusCopy: Record<VideoClipOut["status"], string> = {
  pending: "Waiting",
  queued: "Queued",
  rendering: "Rendering",
  succeeded: "Ready",
  failed: "Failed",
};

const projectStatusCopy: Record<VideoProjectOut["status"], string> = {
  queued: "Queued",
  generating: "Generating",
  ready: "Ready",
  partial: "Partly ready",
  failed: "Failed",
};

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const remainder = total % 60;
  return minutes > 0 ? `${minutes}:${String(remainder).padStart(2, "0")}` : `${remainder}s`;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return "Something went wrong. Please try again.";
}

function needsFreshPlan(clip: VideoClipOut): boolean {
  return (clip.error ?? "").toLowerCase().includes("failed validation");
}

function ClipStatusIcon({ clip }: { clip: VideoClipOut }) {
  if (clip.status === "succeeded") {
    return <CheckCircle2 className="size-4 text-emerald-600" aria-hidden />;
  }
  if (clip.status === "failed") {
    return <AlertCircle className="size-4 text-destructive" aria-hidden />;
  }
  if (clip.status === "rendering" || clip.status === "queued") {
    return <Loader2 className="size-4 animate-spin text-primary" aria-hidden />;
  }
  return <Clock3 className="size-4 text-muted-foreground" aria-hidden />;
}

export function VideoDialog({ graphId, conceptId, title, onClose }: Props) {
  const [project, setProject] = useState<VideoProjectOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [sequential, setSequential] = useState(false);
  const [playerNonce, setPlayerNonce] = useState(0);

  const projectId = project?.id;
  const projectStatus = project?.status;

  useEffect(() => {
    let cancelled = false;
    getConceptVideo(graphId, conceptId)
      .then((next) => {
        if (!cancelled) setProject(next);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        if (cause instanceof ApiError && cause.status === 404) return;
        setError(errorMessage(cause));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [graphId, conceptId]);

  // Poll only while work is in flight so revisiting a finished video is cheap.
  useEffect(() => {
    if (!projectId || (projectStatus !== "queued" && projectStatus !== "generating")) {
      return;
    }
    let cancelled = false;
    const timer = window.setInterval(() => {
      getVideo(projectId)
        .then((next) => {
          if (!cancelled) {
            setProject(next);
            setError(null);
          }
        })
        .catch((cause: unknown) => {
          if (!cancelled) setError(errorMessage(cause));
        });
    }, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [projectId, projectStatus]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const runAction = useCallback(async (label: string, action: () => Promise<VideoProjectOut>) => {
    setBusy(label);
    setError(null);
    setPlaybackError(null);
    try {
      setProject(await action());
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }, []);

  const clips = project?.clips ?? [];
  const playable = clips.filter((clip) => clip.status === "succeeded" && clip.playback_url);
  const selected =
    clips.find((clip) => clip.id === selectedClipId) ??
    clips.find((clip) => clip.status === "succeeded") ??
    clips[0] ??
    null;
  const succeeded = clips.filter((clip) => clip.status === "succeeded").length;
  const failed = clips.filter((clip) => clip.status === "failed").length;
  const progress = clips.length > 0 ? Math.round((succeeded / clips.length) * 100) : 0;
  const working = projectStatus === "queued" || projectStatus === "generating";
  const selectedPlayable =
    selected && selected.status === "succeeded" && selected.playback_url ? selected : null;

  const handleClipSelect = (clip: VideoClipOut) => {
    setSequential(false);
    setPlaybackError(null);
    setSelectedClipId(clip.id);
  };

  const handlePlayAll = () => {
    if (playable.length === 0) return;
    setPlaybackError(null);
    setSequential(true);
    setSelectedClipId(playable[0].id);
    setPlayerNonce((value) => value + 1);
  };

  const handleEnded = () => {
    if (!sequential) return;
    const index = playable.findIndex((clip) => clip.id === selectedClipId);
    const next = index >= 0 ? playable[index + 1] : undefined;
    if (next) {
      setSelectedClipId(next.id);
    } else {
      setSequential(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] overflow-y-auto bg-foreground/30 px-4 py-6 backdrop-blur-sm sm:py-10"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="video-dialog-title"
        className="mx-auto w-full max-w-4xl overflow-hidden rounded-2xl border border-border bg-card shadow-[0_24px_80px_rgba(20,32,27,0.18)]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <Film className="size-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <h2 id="video-dialog-title" className="text-lg font-semibold tracking-tight">
                Concept video
              </h2>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{title}</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close concept video"
            onClick={onClose}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div className="px-5 py-5 sm:px-6">
          {error ? (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-3 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{error}</span>
            </div>
          ) : null}

          {loading ? (
            <div className="flex items-center gap-3 rounded-xl border border-border bg-[#faf9f5] px-4 py-6 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Checking for an existing video…
            </div>
          ) : !project ? (
            <div className="rounded-xl border border-border bg-[#faf9f5] p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Sparkles className="size-4" aria-hidden />
                </span>
                <div>
                  <h3 className="text-base font-semibold tracking-tight">
                    Turn this concept into a short animated lesson
                  </h3>
                  <p className="mt-1.5 max-w-xl text-sm leading-6 text-muted-foreground">
                    AceFlow plans a few focused clips from this concept and its syllabus context,
                    writes a Manim scene for each one, and renders them in the background. You can
                    watch each clip on its own or play the whole sequence.
                  </p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Button
                  onClick={() =>
                    void runAction("generate", () => generateConceptVideo(graphId, conceptId))
                  }
                  disabled={busy !== null}
                >
                  {busy === "generate" ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Sparkles className="size-4" aria-hidden />
                  )}
                  Generate video
                </Button>
                <span className="text-xs text-muted-foreground">
                  Usually a few short clips; you can leave this open while it renders.
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="rounded-xl border border-border bg-[#faf9f5] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold tracking-tight">{project.title}</h3>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em]",
                          project.status === "ready" &&
                            "bg-emerald-100 text-emerald-800",
                          project.status === "partial" && "bg-amber-100 text-amber-800",
                          project.status === "failed" && "bg-red-100 text-red-800",
                          working && "bg-primary/10 text-primary",
                        )}
                      >
                        {projectStatusCopy[project.status]}
                      </span>
                    </div>
                    {project.summary ? (
                      <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted-foreground">
                        {project.summary}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {playable.length > 0 ? (
                      <Button size="sm" variant="outline" onClick={handlePlayAll}>
                        <Play className="size-3.5" aria-hidden /> Play all
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void runAction("regenerate", () => regenerateVideo(project.id))
                      }
                      disabled={busy !== null || working}
                    >
                      {busy === "regenerate" ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden />
                      ) : (
                        <RefreshCw className="size-3.5" aria-hidden />
                      )}
                      Regenerate
                    </Button>
                  </div>
                </div>

                {clips.length > 0 ? (
                  <div className="mt-3">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        {working
                          ? `Rendering ${succeeded} of ${clips.length} clips`
                          : `${succeeded} of ${clips.length} clips ready${failed ? ` · ${failed} failed` : ""}`}
                      </span>
                      <span>{progress}%</span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label="Video generation progress"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={progress}
                      className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"
                    >
                      <div
                        className="h-full rounded-full bg-primary transition-[width] duration-500"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>
                ) : null}

                {project.error ? (
                  <p className="mt-3 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs leading-5 text-destructive">
                    {project.error}
                  </p>
                ) : null}
              </div>

              {clips.length === 0 ? (
                <div className="flex items-center gap-3 rounded-xl border border-dashed border-border px-4 py-8 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  {working
                    ? "Planning the lesson and writing the scenes…"
                    : "No clips were created. Regenerate to try again."}
                </div>
              ) : (
                <div className="grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
                  <div className="min-w-0">
                    {selectedPlayable ? (
                      <div className="overflow-hidden rounded-xl border border-border bg-black">
                        <video
                          key={`${selectedPlayable.id}-${playerNonce}`}
                          className="aspect-video w-full"
                          controls
                          autoPlay={sequential}
                          playsInline
                          crossOrigin="use-credentials"
                          src={videoPlaybackUrl(selectedPlayable.playback_url!)}
                          onEnded={handleEnded}
                          onError={() =>
                            setPlaybackError(
                              "The video file could not be loaded. Try reopening this concept.",
                            )
                          }
                        />
                      </div>
                    ) : selected && selected.status === "failed" ? (
                      <div className="rounded-xl border border-destructive/25 bg-destructive/5 p-5">
                        <div className="flex items-start gap-2 text-sm font-medium text-destructive">
                          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                          This clip failed to render
                        </div>
                        <p className="mt-2 break-words text-xs leading-5 text-destructive/90">
                          {selected.error ?? "The renderer did not return a video."}
                        </p>
                        {needsFreshPlan(selected) ? (
                          <p className="mt-3 text-xs leading-5 text-muted-foreground">
                            This clip needs a new plan. Use Regenerate to replace the generated
                            scene.
                          </p>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="mt-3"
                            onClick={() =>
                              void runAction("retry", () =>
                                retryVideoClip(project.id, selected.id),
                              )
                            }
                            disabled={busy !== null || working}
                          >
                            {busy === "retry" ? (
                              <Loader2 className="size-3.5 animate-spin" aria-hidden />
                            ) : (
                              <RotateCcw className="size-3.5" aria-hidden />
                            )}
                            Retry this clip
                          </Button>
                        )}
                      </div>
                    ) : (
                      <div className="flex aspect-video items-center justify-center rounded-xl border border-dashed border-border bg-[#faf9f5] px-6 text-center">
                        <div>
                          <Loader2 className="mx-auto size-5 animate-spin text-primary" aria-hidden />
                          <p className="mt-2 text-sm text-muted-foreground">
                            {selected
                              ? `${clipStatusCopy[selected.status]} — the clip will appear here when it is ready.`
                              : "Choose a clip to watch."}
                          </p>
                        </div>
                      </div>
                    )}

                    {playbackError ? (
                      <p className="mt-2 text-xs text-destructive">{playbackError}</p>
                    ) : null}

                    {selected ? (
                      <div className="mt-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span>
                            Clip {selected.position + 1} of {clips.length}
                          </span>
                          <span aria-hidden>·</span>
                          <span>{formatDuration(selected.duration_seconds)}</span>
                          <span aria-hidden>·</span>
                          <span>{clipStatusCopy[selected.status]}</span>
                        </div>
                        <p className="mt-1 text-sm font-medium text-foreground">{selected.title}</p>
                        <p className="mt-1 text-xs leading-5 text-muted-foreground">
                          {selected.objective}
                        </p>
                        {selected.narration ? (
                          <details className="mt-2 text-xs text-muted-foreground">
                            <summary className="cursor-pointer select-none hover:text-foreground">
                              Narration
                            </summary>
                            <p className="mt-1.5 leading-5">{selected.narration}</p>
                          </details>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                      <ListVideo className="size-3.5" aria-hidden />
                      Clips
                    </div>
                    <ol className="mt-2 space-y-2" aria-label="Video clips">
                      {clips.map((clip) => {
                        const active = clip.id === selected?.id;
                        return (
                          <li key={clip.id}>
                            <button
                              type="button"
                              onClick={() => handleClipSelect(clip)}
                              aria-current={active ? "true" : undefined}
                              className={cn(
                                "w-full rounded-xl border px-3 py-2.5 text-left transition-colors",
                                active
                                  ? "border-primary/50 bg-primary/[0.04]"
                                  : "border-border bg-white hover:border-primary/30",
                              )}
                            >
                              <span className="flex items-start gap-2">
                                <span className="mt-0.5">
                                  <ClipStatusIcon clip={clip} />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="flex items-start justify-between gap-2">
                                    <span className="text-sm font-medium leading-5 text-foreground">
                                      {clip.title}
                                    </span>
                                    <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                                      {formatDuration(clip.duration_seconds)}
                                    </span>
                                  </span>
                                  <span className="mt-0.5 block text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
                                    {clipStatusCopy[clip.status]}
                                  </span>
                                </span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                    {failed > 0 ? (
                      <p className="mt-3 text-[11px] leading-5 text-muted-foreground">
                        A failed clip does not remove the clips that finished. Open it to retry, or
                        regenerate the whole video.
                      </p>
                    ) : null}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
