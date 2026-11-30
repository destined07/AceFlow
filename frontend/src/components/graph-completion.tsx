import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

type CompletionToggleProps = {
  title: string;
  completed: boolean;
  onToggle: () => void;
  compact?: boolean;
};

/** Shared tick control. It never bubbles into node selection or group toggles. */
export function CompletionToggle({
  title,
  completed,
  onToggle,
  compact = false,
}: CompletionToggleProps) {
  return (
    <button
      type="button"
      aria-label={completed ? `Mark ${title} not done` : `Mark ${title} done`}
      aria-pressed={completed}
      data-completed={completed ? "true" : "false"}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        compact ? "size-6" : "h-7 gap-1.5 px-2.5 text-xs font-medium",
        completed
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-primary",
      )}
    >
      <Check className={cn("size-3.5", completed ? "opacity-100" : "opacity-0")} aria-hidden />
      {compact ? null : <span>{completed ? "Done" : "Mark done"}</span>}
    </button>
  );
}

export const completedNodeClass =
  "border-emerald-400 bg-emerald-50 text-emerald-950 ring-1 ring-emerald-200";
