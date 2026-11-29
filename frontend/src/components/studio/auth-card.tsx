"use client";

import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { ApiError, login, logout, register, type User } from "@/lib/api";
import { cn } from "@/lib/utils";
import { describeError } from "./types";

type Props = {
  user: User | null;
  onAuthenticated: (user: User) => void;
  onSignedOut: () => void;
};

type Mode = "register" | "login";

export function AuthCard({ user, onAuthenticated, onSignedOut }: Props) {
  const [mode, setMode] = useState<Mode>("register");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  async function signOut() {
    setBusy(true);
    setError(null);
    try {
      await logout();
      onSignedOut();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-border bg-card/70 p-5" aria-label="Account">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">01 · account</p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight">Your workspace</h2>
        </div>
        <span className="rounded-full border border-border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
          httpOnly cookie
        </span>
      </div>

      {user ? (
        <div className="mt-5 space-y-3">
          <div className="rounded-lg border border-primary/25 bg-primary/5 p-3">
            <p className="text-[11px] text-muted-foreground">Signed in as</p>
            <p className="mt-1 break-all font-mono text-sm text-foreground">{user.email}</p>
          </div>
          <Button variant="outline" onClick={() => void signOut()} disabled={busy} className="w-full">
            {busy ? "Signing out…" : "Log out"}
          </Button>
        </div>
      ) : (
        <>
          <div role="tablist" aria-label="Account mode" className="mt-5 flex gap-1 rounded-lg border border-border bg-black/20 p-1">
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
                className="mt-1 w-full rounded-md border border-border bg-black/25 px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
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
                className="mt-1 w-full rounded-md border border-border bg-black/25 px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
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
        <p role="alert" className="mt-3 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-200">
          {error}
        </p>
      ) : null}
    </section>
  );
}
