"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button, type ButtonProps } from "@/components/ui/button";
import { startDemo } from "@/lib/api";
import { notifyAuthChanged } from "@/lib/auth-events";

type Props = Omit<ButtonProps, "onClick"> & {
  label?: string;
  busyLabel?: string;
};

export function TryDemoButton({
  label = "Try demo",
  busyLabel = "Starting demo…",
  className,
  disabled,
  ...props
}: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enterDemo() {
    setBusy(true);
    setError(null);
    try {
      const user = await startDemo();
      notifyAuthChanged(user);
      router.push("/studio");
    } catch {
      setError("The demo is unavailable right now.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-stretch">
      <Button
        {...props}
        type="button"
        disabled={busy || disabled}
        onClick={() => void enterDemo()}
        className={className}
      >
        {busy ? busyLabel : label}
      </Button>
      {error ? (
        <span role="alert" className="mt-1 text-center text-[11px] text-red-700">
          {error}
        </span>
      ) : null}
    </span>
  );
}
