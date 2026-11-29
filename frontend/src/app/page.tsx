import {
  ArrowRight,
  Check,
  GitBranch,
  Layers3,
  ShieldCheck,
  Sparkles,
  TimerReset,
} from "lucide-react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";

import { ConceptMap } from "@/components/concept-map";
import { HealthCard } from "@/components/health-card";
import { buttonVariants } from "@/components/ui/button";
import { API_URL } from "@/lib/api";
import { cn } from "@/lib/utils";

type FoundationItem = {
  icon: LucideIcon;
  title: string;
  body: string;
};

const foundation: FoundationItem[] = [
  {
    icon: Layers3,
    title: "Two layers, never mixed",
    body: "The curriculum graph stores structure. The learner overlay stores mastery, evidence, and review state. No table does both.",
  },
  {
    icon: ShieldCheck,
    title: "Proposals, then checks",
    body: "Model output is untrusted input. Schemas, DAG checks, provenance spans, and bounded retries decide what is stored.",
  },
  {
    icon: GitBranch,
    title: "Evidence, not completion",
    body: "A checked box is not understanding. Mastery will be a probabilistic estimate with an evidence count beside it.",
  },
  {
    icon: TimerReset,
    title: "Bounded by design",
    body: "Jobs carry leases and attempt limits. LLM calls carry timeouts. Traces record hashes and previews, not full documents.",
  },
];

const phases = [
  ["0", "Foundation", "done"],
  ["1", "Syllabus → graph", "done"],
  ["2", "Graph + concept pages", "now"],
  ["3", "Teaching + quizzes", "queued"],
  ["4", "Learner model", "queued"],
  ["5", "Manim visualiser", "queued"],
  ["6", "Assessments", "queued"],
  ["7", "Evaluation", "queued"],
  ["8", "Packaging", "queued"],
] as const;

export default function Home() {
  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-5 pb-16 pt-6 sm:px-8">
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

        <nav className="flex items-center gap-1 rounded-full border border-border bg-card/70 p-1 text-xs text-muted-foreground backdrop-blur">
          <span className="rounded-full bg-muted px-3 py-1.5 text-foreground">Overview</span>
          <Link href="/studio" className="px-3 py-1.5 hover:text-foreground">
            Studio
          </Link>
          <Link href="/graphs" className="px-3 py-1.5 hover:text-foreground">
            Graph pages
          </Link>
          <span className="px-3 py-1.5" title="Phase 3 — not implemented">
            Practice
          </span>
          <span className="px-3 py-1.5" title="Phase 4 — not implemented">
            Review
          </span>
        </nav>
      </header>

      <section className="grid items-start gap-12 pb-16 pt-20 lg:grid-cols-[1.1fr_0.9fr] lg:pt-28">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-primary">
            <Sparkles className="size-3.5" />
            Phase 2 · graph + concept pages
          </div>

          <h1 className="mt-6 max-w-2xl text-balance text-5xl font-semibold leading-[1.02] tracking-[-0.045em] sm:text-6xl">
            A syllabus in.
            <br />
            A map of what you
            <span className="text-primary"> actually know</span> out.
          </h1>

          <p className="mt-6 max-w-xl text-pretty text-base leading-7 text-muted-foreground">
            Phase 2 is live: open a published syllabus graph, search and select concepts, follow
            prerequisite links, and inspect syllabus provenance. Teaching, quizzes, and learner
            mastery are planned for later phases and are not implemented yet.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/studio" className={cn(buttonVariants({ size: "lg" }))}>
              Open the studio
              <ArrowRight className="size-4" />
            </Link>
            <Link href="#foundation" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
              See the foundation
            </Link>
            <a
              href={`${API_URL}/docs`}
              target="_blank"
              rel="noreferrer"
              className={cn(buttonVariants({ variant: "ghost", size: "lg" }))}
            >
              Open API docs
            </a>
          </div>

          <p className="mt-5 max-w-lg text-xs leading-5 text-muted-foreground">
            This page reports only what the running services return. No invented progress, metrics,
            or sample learners. Graph proposals always require human review before publishing.
          </p>
        </div>

        <div className="relative">
          <div className="absolute -inset-3 -z-10 rounded-3xl bg-primary/5 blur-2xl" />
          <div className="rounded-2xl border border-border bg-card/85 p-5 shadow-2xl shadow-black/30 backdrop-blur">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                  system check
                </p>
                <p className="mt-1 text-sm font-medium">Phase 2 services</p>
              </div>
              <span className="rounded-full border border-border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                local
              </span>
            </div>

            <div className="mt-4">
              <HealthCard />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-border bg-black/20 p-3">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                  curriculum
                </p>
                <p className="mt-1 text-sm">Graph</p>
                <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
                  target: versioned, editable
                </p>
              </div>
              <div className="rounded-lg border border-border bg-black/20 p-3">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                  learner
                </p>
                <p className="mt-1 text-sm">Overlay</p>
                <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
                  target: mastery, evidence
                </p>
              </div>
            </div>

            <div className="mt-4">
              <ConceptMap />
            </div>
          </div>
        </div>
      </section>

      <section id="foundation" className="scroll-mt-8 border-t border-border pt-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] tracking-[0.2em] text-primary">
              Phase 0 · foundation
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight">The foundation is boring on purpose.</h2>
          </div>
          <p className="max-w-md text-sm leading-6 text-muted-foreground">
            Phase 0 is complete: a clean build, a real job boundary, a deterministic fake model, and
            a written trust model. Phases 1 and 2 add the syllabus workflow and published graph
            navigation on top of it.
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {foundation.map(({ icon: Icon, title, body }) => (
            <article
              key={title}
              className="rounded-xl border border-border bg-card/65 p-5 transition-colors hover:border-primary/25"
            >
              <Icon className="size-5 text-primary" />
              <h3 className="mt-4 text-base font-medium">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{body}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="architecture" className="mt-16 grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="rounded-xl border border-border bg-card/65 p-6">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-accent">
            the central rule
          </p>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight">
            Completion is not mastery.
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            The graph says what can be learned. The overlay says what this student has evidenced.
            Keeping them apart is what makes recommendations explainable and grades auditable.
          </p>
          <ul className="mt-5 space-y-2 text-sm text-muted-foreground">
            {[
              "Curriculum edits never rewrite a learner's history.",
              "Mastery always carries an evidence count.",
              "Low-confidence grades carry less weight.",
              "The student can override a recommendation.",
            ].map((line) => (
              <li key={line} className="flex gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                {line}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-border bg-card/65 p-6">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
              build order
            </p>
            <span className="font-mono text-[10px] text-muted-foreground">9 gates</span>
          </div>
          <ol className="mt-5 space-y-1">
            {phases.map(([number, label, status]) => (
              <li
                key={number}
                className={cn(
                  "grid grid-cols-[2rem_1fr_auto] items-center gap-3 rounded-md px-2 py-2 text-sm",
                  status === "now" ? "bg-primary/10 text-foreground" : "text-muted-foreground",
                )}
              >
                <span className="font-mono text-xs text-muted-foreground">{number}</span>
                <span>{label}</span>
                <span
                  className={cn(
                    "font-mono text-[9px] uppercase tracking-[0.14em]",
                    status === "now" ? "text-primary" : "text-muted-foreground/60",
                  )}
                >
                  {status}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <footer className="mt-16 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6 text-xs text-muted-foreground">
        <p>
          <span className="text-foreground">AceFlow</span> · Plan, Visualise, and Ace.
        </p>
        <p className="font-mono text-[10px] uppercase tracking-[0.14em]">
          phase 2 · graph + concept pages · no fabricated metrics
        </p>
      </footer>
    </main>
  );
}
