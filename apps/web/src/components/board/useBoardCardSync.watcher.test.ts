import { describe, expect, it } from "vitest";
import { shouldFlushQueue } from "./useBoardCardSync";

describe("shouldFlushQueue (watcher gate)", () => {
  it("does not flush when the queue is empty", () => {
    expect(shouldFlushQueue({ size: () => 0, nextRetryMs: () => 0 })).toBe(false);
  });

  it("does not flush while the head write is in backoff", () => {
    // Backoff unexpired: the queue's self-retry timer owns the retry.
    expect(shouldFlushQueue({ size: () => 1, nextRetryMs: () => 5000 })).toBe(false);
  });

  it("flushes when a write is queued and not in backoff", () => {
    expect(shouldFlushQueue({ size: () => 1, nextRetryMs: () => 0 })).toBe(true);
  });

  it("treats a tiny positive backoff as not ready", () => {
    expect(shouldFlushQueue({ size: () => 2, nextRetryMs: () => 1 })).toBe(false);
  });
});
