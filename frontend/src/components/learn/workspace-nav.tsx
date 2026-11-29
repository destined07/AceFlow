import Link from "next/link";

import { cn } from "@/lib/utils";

type Tab = "overview" | "studio" | "graphs";

const tabs: { key: Tab; label: string; href: string }[] = [
  { key: "overview", label: "Overview", href: "/" },
  { key: "studio", label: "Studio", href: "/studio" },
  { key: "graphs", label: "Graphs", href: "/graphs" },
];

export function WorkspaceNav({ active }: { active: Tab }) {
  return (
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
      <nav
        aria-label="Workspace"
        className="flex items-center gap-1 rounded-full border border-border bg-card/70 p-1 text-xs text-muted-foreground"
      >
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={active === tab.key ? "page" : undefined}
            className={cn(
              "rounded-full px-3 py-1.5 transition-colors",
              active === tab.key
                ? "bg-muted text-foreground"
                : "hover:text-foreground",
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
