"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, LogOut, RotateCcw } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import {
  getMe,
  logout,
  resetDemo,
  startDemo,
  type User,
} from "@/lib/api";
import {
  AUTH_CHANGE_EVENT,
  notifyAuthChanged,
  notifyAuthIntent,
} from "@/lib/auth-events";
import { cn } from "@/lib/utils";

export function SiteHeader() {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getMe()
      .then((current) => {
        if (active) setUser(current);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onAuthChange = (event: Event) => {
      setUser((event as CustomEvent<User | null>).detail);
      setMenuOpen(false);
    };
    window.addEventListener(AUTH_CHANGE_EVENT, onAuthChange);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, onAuthChange);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const links = user
    ? [
        { href: "/", label: "Overview" },
        { href: "/studio", label: "Dashboard" },
        { href: "/graphs", label: "Workspace" },
      ]
    : [
        { href: "/", label: "Overview" },
        { href: "/studio", label: "Studio" },
        { href: "/graphs", label: "Graphs" },
      ];

  function authHref(mode: "login" | "register") {
    return `/studio?auth=${mode}#account`;
  }

  function goToAuth(mode: "login" | "register") {
    notifyAuthIntent(mode);
    router.push(authHref(mode));
  }

  async function enterDemo() {
    setBusy(true);
    setError(null);
    try {
      const current = await startDemo();
      setUser(current);
      notifyAuthChanged(current);
      router.push("/studio");
    } catch {
      setError("The demo is unavailable right now.");
    } finally {
      setBusy(false);
    }
  }

  async function resetCurrentDemo() {
    setBusy(true);
    setError(null);
    try {
      const current = await resetDemo();
      setUser(current);
      notifyAuthChanged(current);
      router.push("/studio");
    } catch {
      setError("Could not reset the demo.");
    } finally {
      setBusy(false);
    }
  }

  async function exitDemo() {
    setBusy(true);
    setError(null);
    try {
      await logout();
      setUser(null);
      notifyAuthChanged(null);
      router.push("/");
    } catch {
      setError("Could not leave the demo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-8">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5" aria-label="AceFlow home">
            <span className="grid size-8 place-items-center rounded-lg border border-primary/25 bg-primary/10 font-mono text-sm font-semibold text-primary">
              A
            </span>
            <span>
              <span className="block text-sm font-semibold leading-4 tracking-tight">AceFlow</span>
              <span className="block text-[10px] leading-4 text-muted-foreground">
                Plan, Visualise, and Ace.
              </span>
            </span>
          </Link>

          <nav aria-label="Main navigation" className="hidden items-center gap-1 sm:flex">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={pathname === link.href ? "page" : undefined}
                className={cn(
                  "rounded-md px-2.5 py-1.5 text-xs transition-colors",
                  pathname === link.href
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {user ? (
            <>
              {user.is_demo ? (
                <span className="rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-accent">
                  Demo workspace
                </span>
              ) : null}
              <div className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((open) => !open)}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "gap-1.5",
                  )}
                >
                  <span className="max-w-[160px] truncate">{user.email}</span>
                  <ChevronDown className="size-3.5" aria-hidden />
                </button>
                {menuOpen ? (
                  <div
                    role="menu"
                    aria-label="Account"
                    className="absolute right-0 top-full z-50 mt-2 w-56 rounded-lg border border-border bg-card p-1.5 shadow-sm"
                  >
                    <p className="px-2.5 py-2 text-[11px] text-muted-foreground">Signed in as</p>
                    <p className="break-all px-2.5 pb-2 font-mono text-[11px] text-foreground">
                      {user.email}
                    </p>
                    <div className="border-t border-border pt-1.5">
                      {user.is_demo ? (
                        <>
                          <button
                            type="button"
                            role="menuitem"
                            disabled={busy}
                            onClick={() => void resetCurrentDemo()}
                            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs hover:bg-muted disabled:opacity-50"
                          >
                            <RotateCcw className="size-3.5" aria-hidden /> Reset demo
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            disabled={busy}
                            onClick={() => void exitDemo()}
                            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs hover:bg-muted disabled:opacity-50"
                          >
                            <LogOut className="size-3.5" aria-hidden /> Exit demo
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          role="menuitem"
                          disabled={busy}
                          onClick={() => void exitDemo()}
                          className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs hover:bg-muted disabled:opacity-50"
                        >
                          <LogOut className="size-3.5" aria-hidden /> Log out
                        </button>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            </>
          ) : ready ? (
            <>
              <button
                type="button"
                onClick={() => void enterDemo()}
                disabled={busy}
                className={cn(buttonVariants({ variant: "outline", size: "sm" }), "disabled:opacity-50")}
              >
                Try demo
              </button>
              <button
                type="button"
                onClick={() => goToAuth("login")}
                className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => goToAuth("register")}
                className={cn(buttonVariants({ size: "sm" }))}
              >
                Sign up
              </button>
            </>
          ) : null}
        </div>
      </div>
      {error ? (
        <p role="alert" className="border-t border-border px-5 py-1.5 text-center text-[11px] text-red-700 sm:px-8">
          {error}
        </p>
      ) : null}
    </header>
  );
}
