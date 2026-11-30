"use client";

import { useEffect } from "react";
import { Film, X } from "lucide-react";

import { Button } from "@/components/ui/button";

type Props = {
  open: boolean;
  title: string;
  onClose: () => void;
};

export function VideoDialog({ open, title, onClose }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] grid place-items-center bg-foreground/25 px-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="video-dialog-title"
        className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-[0_24px_80px_rgba(20,32,27,0.16)]"
      >
        <div className="flex items-start justify-between gap-4">
          <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
            <Film className="size-5" aria-hidden />
          </span>
          <button
            type="button"
            aria-label="Close video preview"
            onClick={onClose}
            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <h2 id="video-dialog-title" className="mt-4 text-xl font-semibold tracking-tight">
          Video is not available yet
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          This is a placeholder entry point for a short visual explanation of{" "}
          <span className="font-medium text-foreground">{title}</span>. AceFlow does not render
          videos yet.
        </p>
        <p className="mt-3 rounded-lg border border-border bg-muted/60 p-3 text-xs leading-5 text-muted-foreground">
          Nothing is generated, queued, or stored today.
        </p>
        <Button className="mt-5 w-full" onClick={onClose}>
          Back to the concept
        </Button>
      </div>
    </div>
  );
}
