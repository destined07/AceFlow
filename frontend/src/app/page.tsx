import {
  ArrowRight,
  Check,
  FileSearch,
  GitBranch,
  Layers3,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";

import { HealthCard } from "@/components/health-card";
import { TryDemoButton } from "@/components/try-demo-button";
import { buttonVariants } from "@/components/ui/button";
import { API_URL } from "@/lib/api";
import { cn } from "@/lib/utils";

type Step = {
  number: string;
  title: string;
  body: string;
};

type Feature = {
  icon: LucideIcon;
  title: string;
  body: string;
};

const steps: Step[] = [
  {
    number: "01",
    title: "Plan",
    body: "Add pasted text or a text-based PDF. AceFlow extracts the source pages and an AI analyst proposes the concept hierarchy and prerequisites.",
  },
  {
    number: "02",
    title: "Visualise",
    body: "Review every proposal, accept or reject prerequisite edges, publish a version, and explore the top-down DAG with search, filters, and collapsible groups.",
  },
  {
    number: "03",
    title: "Ace",
    body: "Open a concept to see its prerequisites, dependents, and exact syllabus provenance. Teaching, quizzes, and mastery tracking are not implemented yet.",
  },
];

const features: Feature[] = [
  {
    icon: GitBranch,
    title: "Prerequisite-aware DAGs",
    body: "Hierarchy and prerequisites are different edge types. Multi-parent concepts stay intact, and every graph is checked in code before it is stored.",
  },
  {
    icon: ShieldCheck,
    title: "Review before publish",
    body: "Model output is treated as a proposal. Validation, provenance checks, and a human review step decide what becomes a published graph.",
  },
  {
    icon: FileSearch,
    title: "Source-linked concepts",
    body: "Each concept points back to the syllabus page and quote it came from, so a graph claim can be inspected at any time.",
  },
  {
    icon: Layers3,
    title: "One isolated demo",
    body: "Try the full authenticated workspace with synthetic data. The demo cannot read real accounts, and reset restores the seeded graph.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8">
      <section className="grid items-center gap-12 pb-16 pt-12 lg:grid-cols-[1.02fr_0.98fr] lg:pt-20">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-primary">
            <Sparkles className="size-3.5" aria-hidden />
            Plan → Visualise → Ace
          </span>

          <h1 className="mt-6 max-w-2xl text-balance text-5xl font-semibold leading-[1.03] tracking-[-0.045em] sm:text-6xl">
            Turn a syllabus into a concept map you can follow.
          </h1>

          <p className="mt-6 max-w-xl text-pretty text-base leading-7 text-muted-foreground">
            A syllabus lists topics, but it rarely makes prerequisites explicit. AceFlow extracts a
            reviewable concept graph, validates its structure, and keeps every concept tied to the
            source it came from.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <TryDemoButton size="lg" label="Try the live demo" />
            <Link
              href="/studio?auth=register#account"
              className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
            >
              Sign up
            </Link>
            <Link
              href="/studio?auth=login#account"
              className={cn(buttonVariants({ variant: "ghost", size: "lg" }))}
            >
              Log in
            </Link>
          </div>

          <p className="mt-5 max-w-lg text-xs leading-5 text-muted-foreground">
            No signup required. The demo uses synthetic data and can be reset at any time.
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-2">
          <div className="flex items-center justify-between gap-3 px-2 py-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              published graph · demo workspace
            </p>
            <span className="rounded-full border border-border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
              live preview
            </span>
          </div>
          <div className="overflow-hidden rounded-lg border border-border">
            <Image
              src="/images/demo-graph.png"
              width={734}
              height={540}
              priority
              alt="AceFlow demo graph showing Data structures as a top-down prerequisite DAG with Linear structures, Tree structures, and Graph algorithms branches"
              className="h-auto w-full"
            />
          </div>
          <p className="px-2 pb-1 pt-3 text-[11px] leading-5 text-muted-foreground">
            Captured from the guided demo. Solid edges show hierarchy; dashed edges show
            prerequisites.
          </p>
        </div>
      </section>

      <section id="workflow" className="scroll-mt-24 border-t border-border pt-14">
        <div className="max-w-2xl">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">workflow</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Plan → Visualise → Ace
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            AceFlow builds and explains the plan today. The Ace step is the direction of the
            product, not a claim that teaching and mastery already exist.
          </p>
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {steps.map((step) => (
            <article key={step.number} className="rounded-xl border border-border bg-card/65 p-5">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">
                {step.number}
              </span>
              <h3 className="mt-3 text-lg font-semibold tracking-tight">{step.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{step.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="features" className="mt-16 scroll-mt-24 border-t border-border pt-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">
              what matters
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              Structure you can inspect.
            </h2>
          </div>
          <p className="max-w-md text-sm leading-6 text-muted-foreground">
            The graph is useful only if you can see why an edge exists and who approved it.
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(({ icon: Icon, title, body }) => (
            <article
              key={title}
              className="rounded-xl border border-border bg-card/65 p-5 transition-colors hover:border-primary/25"
            >
              <Icon className="size-5 text-primary" aria-hidden />
              <h3 className="mt-4 text-sm font-semibold">{title}</h3>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">{body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-16 grid items-start gap-8 rounded-xl border border-border bg-card/65 p-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">
            current status
          </p>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight">
            Phase 2 is ready to explore.
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
            Syllabus ingestion, review, versioning, published graph navigation, concept provenance,
            and the isolated demo are implemented. Learner state, quizzes, tutoring, and
            recommendations remain out of scope.
          </p>
          <ul className="mt-5 grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
            {[
              "Human review before publishing",
              "Owner-scoped workspaces",
              "Deterministic fake provider",
              "Real API health check",
            ].map((line) => (
              <li key={line} className="flex items-start gap-2">
                <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
                {line}
              </li>
            ))}
          </ul>
          <div className="mt-6">
            <TryDemoButton variant="outline" label="Open the demo workspace" />
          </div>
        </div>
        <HealthCard />
      </section>

      <footer className="mt-16 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6 text-xs text-muted-foreground">
        <p>
          <span className="text-foreground">AceFlow</span> · Plan, Visualise, and Ace.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/studio" className="hover:text-foreground">
            Studio
          </Link>
          <Link href="/graphs" className="hover:text-foreground">
            Graphs
          </Link>
          <a
            href={`${API_URL}/docs`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 hover:text-foreground"
          >
            API docs <ArrowRight className="size-3" aria-hidden />
          </a>
        </div>
      </footer>
    </main>
  );
}
