import type { JobOut, ValidationIssue } from "@/lib/api";

export type JobView = Pick<JobOut, "id" | "status" | "attempts" | "error" | "result">;

export type JobFailure = {
  message: string;
  issues: ValidationIssue[];
};

export function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Request failed";
}
