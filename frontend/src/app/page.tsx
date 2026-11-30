import {
  ArrowRight,
  Check,
  GitBranch,
  Layers3,
  Search,
  ShieldCheck,
  Sparkles,
  Video,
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
    title: "Add your syllabus",
    body: "Paste the text or upload a text-based PDF. AceFlow reads the structure and proposes the concepts inside it.",
  },
  {
    number: "02",
    title: "Explore the map",
    body: "See units, topics, and concepts laid out top to bottom. Solid lines show structure; dashed lines show what comes first.",
  },
  {
    number: "03",
    title: "Learn one concept",
    body: "Open any box for its overview, subtopics, prerequisites, and the exact syllabus quote it came from.",
  },
];

const features: Feature[] = [
  {
    icon: GitBranch,
    title: "A map, not a chat",
    body: "The whole subject stays visible. Zoom, pan, search, and jump between concepts without losing your place.",
  },
  {
    icon: Layers3,
    title: "Real prerequisites",
    body: "Concepts can build on more than one earlier idea. AceFlow preserves multiple incoming relationships instead of forcing a tree.",
  },
  {
    icon: Search,
    title: "Backed by your source",
    body: "Every concept page shows the syllabus page and quote behind it, so the map stays inspectable.",
  },
  {
    icon: ShieldCheck,
    title: "Private by default",
    body: "Maps belong to your account. The demo is a separate, reset-only workspace with synthetic data.",
  },
];

const working: string[] = [
  "Syllabus text and text-based PDF ingestion",
  "AI-proposed concept maps with review and publishing",
  "Top-down exploring, search, focus, and local done ticks",
  "Concept pages with relationships and source quotes",
];

const coming: string[] = [
  "Generated videos, quizzes, mastery, and recommendations",
  "A real video renderer or Manim pipeline",
  "Any claim of teaching quality or measured outcomes",
];

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8">
      <section className="grid items-center gap-12 pb-16 pt-12 lg:grid-cols-[1.02fr_0.98fr] lg:pt-20">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-primary">
            <Sparkles className="size-3.5" aria-hidden />
            Learn one concept at a time
          </span>

          <h1 className="mt-6 max-w-2xl text-balance text-5xl font-semibold leading-[1.03] tracking-[-0.045em] sm:text-6xl">
            What do you want to learn?
          </h1>

          <p className="mt-6 max-w-xl text-pretty text-base leading-7 text-muted-foreground">
            Paste a syllabus or upload a PDF. AceFlow turns it into a calm, top-down learning map
            you can explore now and keep coming back to.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <TryDemoButton size="lg" label="Try the live demo" />
            <Link
              href="/studio?auth=register#account"
              className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
            >
              Create your map
            </Link>
            <Link
              href="/studio?auth=login#account"
              className={cn(buttonVariants({ variant: "ghost", size: "lg" }))}
            >
              Log in
            </Link>
          </div>

          <p className="mt-5 max-w-lg text-xs leading-5 text-muted-foreground">
            No signup required for the demo. It uses synthetic data and can be reset at any time.
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-2 shadow-[0_20px_60px_rgba(20,32,27,0.06)]">
          <div className="flex items-center justify-between gap-3 px-2 py-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              learning map · demo workspace
            </p>
            <span className="rounded-full border border-border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
              live preview
            </span>
          </div>
          <div className="overflow-hidden rounded-xl border border-border">
            <Image
              src="/images/demo-graph-light.png"
              width={1440}
              height={920}
              priority
              alt="AceFlow learning map showing Data structures as a top-down map with Linear structures, Tree structures, and Graph algorithms branches"
              className="h-auto w-full"
            />
          </div>
          <p className="px-2 pb-1 pt-3 text-[11px] leading-5 text-muted-foreground">
            Captured from the guided demo. Solid lines show hierarchy; dashed lines show
            prerequisites.
          </p>
        </div>
      </section>

      <section id="workflow" className="scroll-mt-24 border-t border-border pt-14">
        <div className="max-w-2xl">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">
            the learner journey
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            A simpler way to study.
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            No dashboard to decode. Start with what you want to learn, then follow the map at your
            own pace.
          </p>
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {steps.map((step) => (
            <article key={step.number} className="rounded-xl border border-border bg-card p-5">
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
              a different shape
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              Structure you can see.
            </h2>
          </div>
          <p className="max-w-md text-sm leading-6 text-muted-foreground">
            The map keeps the whole subject in view while you go deep on one idea at a time.
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(({ icon: Icon, title, body }) => (
            <article
              key={title}
              className="rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/25"
            >
              <Icon className="size-5 text-primary" aria-hidden />
              <h3 className="mt-4 text-sm font-semibold">{title}</h3>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">{body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-16 grid items-start gap-8 rounded-2xl border border-border bg-card p-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">
            honest by default
          </p>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight">Here is where AceFlow is today.</h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
            The learning map and concept pages are real. Videos are a prepared entry point, not a
            working renderer, and no learner mastery is tracked on a server.
          </p>

          <div className="mt-6 grid gap-6 sm:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-foreground">
                Working now
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-muted-foreground">
                {working.map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
                    {line}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-foreground">
                <Video className="size-3.5 text-accent" aria-hidden />
                Not claimed yet
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-muted-foreground">
                {coming.map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent/60" />
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <TryDemoButton variant="outline" label="Open the demo workspace" />
            <Link href="/studio" className="text-xs font-medium text-primary hover:underline">
              Create a learning map <ArrowRight className="inline size-3.5" aria-hidden />
            </Link>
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
            Learn
          </Link>
          <Link href="/graphs" className="hover:text-foreground">
            My maps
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
