import { ApiError } from "@/lib/api/client";

export type CommentCreateFailure =
  | { kind: "transient"; reason: string }
  | { kind: "permanent"; reason: string };

/**
 * Classify a comment-create failure so the caller can decide whether to keep
 * the optimistic comment and retry (transient/ambiguous) or drop it (permanent).
 *
 * Network rejections (fetch TypeError) carry no HTTP status and are ambiguous:
 * the server may have committed, so we treat them as transient and retry rather
 * than silently deleting the user's comment. 5xx/429 are transient; 4xx are
 * permanent (the server will not create it).
 */
export function classifyCommentCreateFailure(error: unknown): CommentCreateFailure {
  const reason = errorMessage(error);
  if (error instanceof ApiError) {
    const transient = error.status >= 500 || error.status === 429;
    return { kind: transient ? "transient" : "permanent", reason };
  }
  if (isNetworkError(error)) {
    return { kind: "transient", reason };
  }
  // Unknown: be conservative and treat as transient (retry, don't silently drop).
  return { kind: "transient", reason };
}

function isNetworkError(error: unknown): boolean {
  if (error instanceof ApiError) return false;
  if (error instanceof TypeError) return true; // fetch network rejection
  if (error && typeof error === "object") {
    // Some wrappers surface a network/abort error without a TypeError.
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
  /** Delay before retry attempt `attempt` (0-based). Return ms. */
  delayMs?: (attempt: number) => number;
  /** Max total attempts (1 = no retry). */
  maxAttempts?: number;
  isTransient?: (error: unknown) => boolean;
}

export type CommentCreateWithRetryResult<T> =
  | { status: "created"; value: T }
  | { status: "permanent"; error: unknown }
  | { status: "transient-exhausted"; error: unknown };

/**
 * Create a comment, retrying transient/ambiguous failures and giving up
 * (without deleting the optimistic comment) after `maxAttempts`.
 *
 * The caller keeps the optimistic comment visible while the result is not
 * "created"; it removes it only on "permanent" or after the caller decides to
 * give up. This is what stops a transient failure from silently deleting a
 * comment the user never confirmed was gone.
 */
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
