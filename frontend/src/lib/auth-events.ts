import type { User } from "./api";

export const AUTH_CHANGE_EVENT = "aceflow:auth-change";
export const AUTH_INTENT_EVENT = "aceflow:auth-intent";

export function notifyAuthChanged(user: User | null) {
  window.dispatchEvent(new CustomEvent<User | null>(AUTH_CHANGE_EVENT, { detail: user }));
}

export function subscribeAuthChanged(listener: (user: User | null) => void) {
  const handler = (event: Event) => listener((event as CustomEvent<User | null>).detail);
  window.addEventListener(AUTH_CHANGE_EVENT, handler);
  return () => window.removeEventListener(AUTH_CHANGE_EVENT, handler);
}

export function notifyAuthIntent(mode: "login" | "register") {
  window.dispatchEvent(new CustomEvent<"login" | "register">(AUTH_INTENT_EVENT, { detail: mode }));
}

export function subscribeAuthIntent(listener: (mode: "login" | "register") => void) {
  const handler = (event: Event) =>
    listener((event as CustomEvent<"login" | "register">).detail);
  window.addEventListener(AUTH_INTENT_EVENT, handler);
  return () => window.removeEventListener(AUTH_INTENT_EVENT, handler);
}
