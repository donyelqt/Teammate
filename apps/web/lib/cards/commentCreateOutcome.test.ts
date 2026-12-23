import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api/client";

import { classifyCommentCreateFailure } from "./commentCreateOutcome";

describe("classifyCommentCreateFailure", () => {
  it("treats a network rejection (TypeError) as transient, not a silent delete", () => {
    expect(classifyCommentCreateFailure(new TypeError("Failed to fetch")).kind).toBe(
      "transient",
    );
  });

  it("treats 5xx as transient", () => {
    expect(classifyCommentCreateFailure(new ApiError(503, "down")).kind).toBe(
      "transient",
    );
  });

  it("treats 429 as transient", () => {
    expect(classifyCommentCreateFailure(new ApiError(429, "slow down")).kind).toBe(
      "transient",
    );
  });

  it("treats 4xx as permanent (server will not create it)", () => {
    expect(classifyCommentCreateFailure(new ApiError(404, "card gone")).kind).toBe(
      "permanent",
    );
    expect(classifyCommentCreateFailure(new ApiError(403, "forbidden")).kind).toBe(
      "permanent",
    );
    expect(classifyCommentCreateFailure(new ApiError(422, "invalid")).kind).toBe(
      "permanent",
    );
  });

  it("treats an unknown error as transient (do not silently drop)", () => {
    expect(classifyCommentCreateFailure("weird").kind).toBe("transient");
  });
});

import { createCommentWithRetry } from "./commentCreateOutcome";

describe("createCommentWithRetry", () => {
  it("retries a transient failure and then creates", async () => {
    let calls = 0;
    const result = await createCommentWithRetry({
      create: async () => {
        calls++;
        if (calls === 1) throw new TypeError("network");
        return { id: "c1" };
      },
      delayMs: () => 0,
      maxAttempts: 3,
    });
    expect(result.status).toBe("created");
    expect(calls).toBe(2);
  });

  it("does not retry a permanent failure", async () => {
    let calls = 0;
    const result = await createCommentWithRetry({
      create: async () => {
        calls++;
        throw new ApiError(404, "gone");
      },
      delayMs: () => 0,
      maxAttempts: 5,
    });
    expect(result.status).toBe("permanent");
    expect(calls).toBe(1);
  });

  it("gives up as transient-exhausted (keeps optimistic) after retries, without a permanent drop", async () => {
    let calls = 0;
    const result = await createCommentWithRetry({
      create: async () => {
        calls++;
        throw new TypeError("network");
      },
      delayMs: () => 0,
      maxAttempts: 3,
    });
    expect(result.status).toBe("transient-exhausted");
    expect(calls).toBe(3);
  });
});
