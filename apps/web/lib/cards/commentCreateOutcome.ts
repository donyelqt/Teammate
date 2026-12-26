import { ApiError } from "@/lib/api/client";

export type CommentCreateFailure =
  | { kind: "transient"; reason: string }
  | { kind: "permanent"; reason: string };

export function classifyCommentCreateFailure(error: unknown): CommentCreateFailure {
  const reason = errorMessage(error);
  if (error instanceof ApiError) {
    const transient = error.status >= 500 || error.status === 429;
    return { kind: transient ? "transient" : "permanent", reason };
  }
  if (isNetworkError(error)) {
    return { kind: "transient", reason };
  }
  return { kind: "transient", reason };
}

function isNetworkError(error: unknown): boolean {
  if (error instanceof ApiError) return false;
  if (error instanceof TypeError) return true;
  if (error && typeof error === "object") {
    const name = (error as { name?: unknown }).name;
    if (name === "TypeError" || name === "AbortError") return true;
  }
  return false;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    const m = (error as { message: unknown }).message;
    if (typeof m === "string") return m;
  }
  return "unknown error";
}

export interface CommentCreateRetryDeps<T> {
  create: () => Promise<T>;
  delayMs?: (attempt: number) => number;
  maxAttempts?: number;
  isTransient?: (error: unknown) => boolean;
}

export type CommentCreateWithRetryResult<T> =
  | { status: "created"; value: T }
  | { status: "permanent"; error: unknown }
  | { status: "transient-exhausted"; error: unknown };

export async function createCommentWithRetry<T>(
  deps: CommentCreateRetryDeps<T>,
): Promise<CommentCreateWithRetryResult<T>> {
  const maxAttempts = Math.max(1, deps.maxAttempts ?? 3);
  const delayMs = deps.delayMs ?? ((attempt) => Math.min(30000, 500 * 2 ** attempt));
  const isTransient = deps.isTransient ?? ((e) => classifyCommentCreateFailure(e).kind === "transient");

  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const value = await deps.create();
      return { status: "created", value };
    } catch (error) {
      lastError = error;
      if (!isTransient(error) || attempt === maxAttempts - 1) {
        const permanent = classifyCommentCreateFailure(error).kind === "permanent";
        return permanent
          ? { status: "permanent", error }
          : { status: "transient-exhausted", error };
      }
      await sleep(delayMs(attempt));
    }
  }
  return { status: "transient-exhausted", error: lastError };
}

function sleep(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}
