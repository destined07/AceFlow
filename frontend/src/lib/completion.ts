"use client";

import { useCallback, useEffect, useState } from "react";

const EMPTY_IDS: ReadonlySet<string> = new Set<string>();

type CompletionState = { key: string; ids: Set<string> };

export function completionStorageKey(graphId: string): string {
  return `aceflow:completed:${graphId}`;
}

/**
 * Completion is deliberately local-only until the learner-state API exists.
 * Sharing the hook keeps ticks consistent between the map and the lesson view.
 */
export function useCompletion(graphId: string) {
  const key = completionStorageKey(graphId);
  const [state, setState] = useState<CompletionState>({ key, ids: new Set() });

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const ids = new Set<string>();
      try {
        const stored = window.localStorage.getItem(key);
        if (stored) {
          for (const id of JSON.parse(stored) as string[]) ids.add(id);
        }
      } catch {
        // Local completion state is optional; storage can be disabled.
      }
      if (active) setState({ key, ids });
    });
    return () => {
      active = false;
    };
  }, [key]);

  const toggle = useCallback(
    (id: string) => {
      setState((current) => {
        const next = new Set(current.key === key ? current.ids : []);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        try {
          window.localStorage.setItem(key, JSON.stringify([...next]));
        } catch {
          // Local completion state is optional; storage can be disabled.
        }
        return { key, ids: next };
      });
    },
    [key],
  );

  const completedIds = state.key === key ? state.ids : EMPTY_IDS;
  return { completedIds, toggle };
}
