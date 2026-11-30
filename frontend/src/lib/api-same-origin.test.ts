import { afterEach, describe, expect, it, vi } from "vitest";

describe("same-origin API configuration", () => {
  const original = process.env.NEXT_PUBLIC_API_URL;

  afterEach(() => {
    if (original === undefined) {
      delete process.env.NEXT_PUBLIC_API_URL;
    } else {
      process.env.NEXT_PUBLIC_API_URL = original;
    }
    vi.resetModules();
  });

  it("uses relative /api paths when the public API URL is empty", async () => {
    vi.resetModules();
    process.env.NEXT_PUBLIC_API_URL = "";
    const { API_URL, apiUrl } = await import("./api");

    expect(API_URL).toBe("");
    expect(apiUrl("/api/health")).toBe("/api/health");
    expect(apiUrl("api/auth/me")).toBe("/api/auth/me");
  });
});
