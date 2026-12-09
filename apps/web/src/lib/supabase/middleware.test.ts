import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { firstBoardPath, redirectHomeToFirstBoard } from "./middleware";

const BOARD_ID = "eeeeeeee-9999-9999-9999-999999999999";

function fakeSupabase(claims: unknown, boards: unknown) {
  return {
    auth: {
      getClaims: vi.fn(async () => ({ data: claims })),
    },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        order: vi.fn(() => ({
          order: vi.fn(() => ({
            limit: vi.fn(async () => ({ data: boards, error: null })),
          })),
        })),
      })),
    })),
  };
}

describe("firstBoardPath", () => {
  it("returns the board path for the first valid board row", () => {
    expect(firstBoardPath([{ id: BOARD_ID }])).toBe(`/board/${BOARD_ID}`);
  });

  it("returns null when there are no boards", () => {
    expect(firstBoardPath([])).toBeNull();
  });

  it("returns null when the row id is not a board id", () => {
    expect(firstBoardPath([{ id: "not-a-board" }])).toBeNull();
    expect(firstBoardPath([{}])).toBeNull();
    expect(firstBoardPath([null])).toBeNull();
  });
});

describe("redirectHomeToFirstBoard", () => {
  it("redirects a signed-in visitor at / to their first board", async () => {
    const request = new NextRequest("http://localhost/");
    const supabase = fakeSupabase(
      { claims: { sub: "99999999-9999-9999-9999-999999999999" } },
      [{ id: BOARD_ID }],
    );

    const response = await redirectHomeToFirstBoard(
      request,
      supabase as never,
    );

    expect(response?.headers.get("location")).toContain(`/board/${BOARD_ID}`);
  });

  it("does not redirect an anonymous visitor at /", async () => {
    const request = new NextRequest("http://localhost/");
    const supabase = fakeSupabase(null, [{ id: BOARD_ID }]);

    const response = await redirectHomeToFirstBoard(
      request,
      supabase as never,
    );

    expect(response).toBeNull();
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it("does not redirect a signed-in visitor away from other paths", async () => {
    const request = new NextRequest("http://localhost/sign-in");
    const supabase = fakeSupabase(
      { claims: { sub: "99999999-9999-9999-9999-999999999999" } },
      [{ id: BOARD_ID }],
    );

    const response = await redirectHomeToFirstBoard(
      request,
      supabase as never,
    );

    expect(response).toBeNull();
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it("falls back to the landing page when the user has no board", async () => {
    const request = new NextRequest("http://localhost/");
    const supabase = fakeSupabase(
      { claims: { sub: "99999999-9999-9999-9999-999999999999" } },
      [],
    );

    const response = await redirectHomeToFirstBoard(
      request,
      supabase as never,
    );

    expect(response).toBeNull();
  });
});
