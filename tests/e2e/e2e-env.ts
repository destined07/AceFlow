import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Shared runtime settings for the real API and worker started by Playwright.
 * A dedicated database keeps E2E runs independent of local development data
 * and guarantees the Phase 1 schema is created from scratch.
 */
const runtimeDir = process.env.ACEFLOW_E2E_RUNTIME_DIR ?? path.join(os.tmpdir(), "aceflow-playwright-e2e");
const dbPath = path.join(runtimeDir, "aceflow.db");
const traceDir = path.join(runtimeDir, "traces");

fs.mkdirSync(runtimeDir, { recursive: true });
fs.mkdirSync(traceDir, { recursive: true });

export const E2E_API_URL = "http://localhost:8010";
export const E2E_WEB_ORIGIN = "http://localhost:3000";
export const E2E_DATABASE_PATH = dbPath;
export const E2E_DATABASE_URL = process.env.ACEFLOW_E2E_DATABASE_URL ?? `sqlite:///${dbPath}`;
export const E2E_TRACE_DIR = traceDir;

export const E2E_API_ENV: Record<string, string> = {
  ACEFLOW_LLM_PROVIDER: "fake",
  ACEFLOW_ENVIRONMENT: "test",
  ACEFLOW_AUTO_CREATE_TABLES: "true",
  ACEFLOW_DATABASE_URL: E2E_DATABASE_URL,
  ACEFLOW_TRACE_DIR: E2E_TRACE_DIR,
  ACEFLOW_CORS_ORIGINS: E2E_WEB_ORIGIN,
};

export function resetE2ERuntime(): void {
  // Playwright also loads this config in workers; only the main process should
  // reset the database before the API server opens it.
  if (process.env.ACEFLOW_E2E_RESET_DONE === "1") return;
  for (const suffix of ["", "-wal", "-shm"]) {
    fs.rmSync(`${dbPath}${suffix}`, { force: true });
  }
  fs.rmSync(traceDir, { recursive: true, force: true });
  fs.mkdirSync(traceDir, { recursive: true });
  process.env.ACEFLOW_E2E_RESET_DONE = "1";
}
