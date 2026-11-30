"use client";

import { useEffect, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { ApiError, login, register, type User } from "@/lib/api";
import { subscribeAuthIntent } from "@/lib/auth-events";
import { cn } from "@/lib/utils";
import { describeError } from "./types";

type Props = {
  user: User | null;
  onAuthenticated: (user: User) => void;
};

type Mode = "register" | "login";

export function AuthCard({ user, onAuthenticated }: Props) {
  const [mode, setMode] = useState<Mode>(() => {
    if (typeof window === "undefined") return "register";
    const requested = new URLSearchParams(window.location.search).get("auth");
    return requested === "login" ? "login" : "register";
  });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return subscribeAuthIntent((next) => {
      setMode(next);
      setError(null);
    });
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = mode === "register" ? await register(email, password) : await login(email, password);
      onAuthenticated(result);
      setPassword("");
    } catch (caught) {
      setError(describeError(caught));
      if (caught instanceof ApiError && caught.status === 401) {
        setError("That email and password do not match an active account.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="account"
      className="scroll-mt-24 rounded-2xl border border-border bg-card p-5 shadow-[0_12px_40px_rgba(20,32,27,0.05)] sm:p-6"
      aria-label="Account"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">
            {user ? "You are signed in" : "Save your learning maps"}
          </h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {user ? "Manage your session from the account menu." : "Sign in or create an account to continue."}
          </p>
        </div>
        <span className="rounded-full border border-border px-2 py-1 text-[10px] text-muted-foreground">
          Private
        </span>
      </div>

      {user ? (
        <div className="mt-5 space-y-3">
          <div className="rounded-lg border border-primary/25 bg-primary/5 p-3">
            <p className="text-[11px] text-muted-foreground">
              {user.is_demo ? "Demo session active" : "Signed in as"}
            </p>
            <p className="mt-1 break-all font-mono text-sm text-foreground">{user.email}</p>
          </div>
          <p className="text-[11px] leading-5 text-muted-foreground">
            Use the account menu in the header to {user.is_demo ? "reset or leave" : "manage"} this
            session.
          </p>
        </div>
      ) : (
        <>
          <div role="tablist" aria-label="Account mode" className="mt-5 flex gap-1 rounded-lg border border-border bg-muted/50 p-1">
            {(["register", "login"] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={mode === value}
                onClick={() => {
                  setMode(value);
                  setError(null);
                }}
                className={cn(
                  "flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                  mode === value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {value === "register" ? "Register" : "Log in"}
              </button>
            ))}
          </div>

          <form className="mt-4 space-y-3" onSubmit={(event) => void submit(event)} aria-label="Account form">
            <label className="block text-xs text-muted-foreground">
              Email
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
              />
            </label>
            <label className="block text-xs text-muted-foreground">
              Password
              <input
                type="password"
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                required
                minLength={mode === "register" ? 10 : undefined}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
              />
            </label>
            {mode === "register" ? (
              <p className="text-[11px] text-muted-foreground">Use at least 10 characters.</p>
            ) : null}
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? "Please wait…" : mode === "register" ? "Create account" : "Sign in"}
            </Button>
          </form>
        </>
      )}

      {error ? (
        <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
          {error}
        </p>
      ) : null}
    </section>
  );
}
