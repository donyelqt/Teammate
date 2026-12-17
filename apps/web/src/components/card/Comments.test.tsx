// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CardId, CommentId, UserId } from "@teammate/shared";
import { isCardId, isCommentId, isUserId } from "@teammate/shared";

import type { CardComment } from "@/lib/cards/commentReducer";
import { Comments } from "./Comments";

afterEach(cleanup);

const NOW = "2026-12-16T12:00:00.000Z";

const CARD_ID = "dddddddd-4444-4444-8444-444444444444";

function toCardId(raw: string): CardId {
  if (!isCardId(raw)) throw new Error("invalid card id");
  return raw;
}

function toCommentId(raw: string): CommentId {
  if (!isCommentId(raw)) throw new Error("invalid comment id");
  return raw;
}

function toUserId(raw: string): UserId {
  if (!isUserId(raw)) throw new Error("invalid user id");
  return raw;
}

const CURRENT_USER = toUserId("aaaaaaaa-1111-4111-8111-111111111111");

function comment(
  id: string,
  authorId: string,
  body: string,
  createdAt = NOW,
): CardComment {
  return {
    id: toCommentId(id),
    card_id: toCardId(CARD_ID),
    author_id: toUserId(authorId),
    body,
    created_at: createdAt,
  };
}

function renderComments(
  comments: CardComment[],
  currentUserId: UserId | null = CURRENT_USER,
) {
  const onAdd = vi.fn();
  const onDelete = vi.fn();
  const view = render(
    <Comments
      cardId={toCardId(CARD_ID)}
      comments={comments}
      currentUserId={currentUserId}
      onAdd={onAdd}
      onDelete={onDelete}
    />,
  );
  return { ...view, onAdd, onDelete };
}

describe("Comments", () => {
  it("shows the empty message when there are no comments", () => {
    renderComments([]);
    expect(screen.getByText("No comments yet.")).toBeTruthy();
  });

  it("renders every comment body in the order given", () => {
    renderComments([
      comment("11111111-1111-4111-8111-111111111111", "aaaaaaaa-1111-4111-8111-111111111111", "First body"),
      comment("22222222-2222-4222-8222-222222222222", "bbbbbbbb-2222-4222-8222-222222222222", "Second body"),
      comment("33333333-3333-4333-8333-333333333333", "aaaaaaaa-1111-4111-8111-111111111111", "Third body"),
    ]);

    const rendered = screen
      .getAllByText(/body/)
      .map((node) => node.textContent);
    expect(rendered).toEqual(["First body", "Second body", "Third body"]);
    expect(screen.queryByText("No comments yet.")).toBeNull();
  });

  it("shows the delete control only for the current user's comments", () => {
    const mine = renderComments(
      [comment("44444444-4444-4444-8444-444444444444", "aaaaaaaa-1111-4111-8111-111111111111", "My body")],
      toUserId("aaaaaaaa-1111-4111-8111-111111111111"),
    );
    expect(
      mine.getByRole("button", { name: "Delete comment" }),
    ).toBeTruthy();
    mine.unmount();

    renderComments(
      [comment("55555555-5555-4555-8555-555555555555", "bbbbbbbb-2222-4222-8222-222222222222", "Their body")],
      toUserId("aaaaaaaa-1111-4111-8111-111111111111"),
    );
    expect(
      screen.queryByRole("button", { name: "Delete comment" }),
    ).toBeNull();
  });

  it("hides every delete control when the viewer is not any comment's author", () => {
    renderComments(
      [
        comment("11111111-1111-4111-8111-111111111111", "aaaaaaaa-1111-4111-8111-111111111111", "My body"),
        comment("22222222-2222-4222-8222-222222222222", "bbbbbbbb-2222-4222-8222-222222222222", "Their body"),
      ],
      toUserId("cccccccc-3333-4333-8333-333333333333"),
    );

    expect(
      screen.queryByRole("button", { name: "Delete comment" }),
    ).toBeNull();
  });

  it("hides every delete control when no user is signed in", () => {
    renderComments([comment("11111111-1111-4111-8111-111111111111", "aaaaaaaa-1111-4111-8111-111111111111", "My body")], null);

    expect(
      screen.queryByRole("button", { name: "Delete comment" }),
    ).toBeNull();
  });

  it("calls onDelete with the clicked comment's id", () => {
    const { onDelete } = renderComments([
      comment("11111111-1111-4111-8111-111111111111", "aaaaaaaa-1111-4111-8111-111111111111", "First body"),
      comment("22222222-2222-4222-8222-222222222222", "aaaaaaaa-1111-4111-8111-111111111111", "Second body"),
    ]);

    const [firstDelete, secondDelete] = screen.getAllByRole("button", {
      name: "Delete comment",
    });

    fireEvent.click(firstDelete!);
    fireEvent.click(secondDelete!);

    expect(onDelete.mock.calls).toEqual([["11111111-1111-4111-8111-111111111111"], ["22222222-2222-4222-8222-222222222222"]]);
  });

  it("submits the trimmed body on Enter and clears the field", () => {
    const { onAdd, onDelete } = renderComments([]);
    const textarea = screen.getByPlaceholderText("Write a comment…");

    fireEvent.change(textarea, { target: { value: "   padded body   " } });
    fireEvent.keyDown(textarea, { key: "Enter" });

    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledWith("padded body");
    expect(onDelete).not.toHaveBeenCalled();
    expect((textarea as HTMLTextAreaElement).value).toBe("");
  });

  it("does not submit when Enter is pressed with Shift held", () => {
    const { onAdd } = renderComments([]);
    const textarea = screen.getByPlaceholderText("Write a comment…");

    fireEvent.change(textarea, { target: { value: "multi\nline" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });

    expect(onAdd).not.toHaveBeenCalled();
    expect((textarea as HTMLTextAreaElement).value).toBe("multi\nline");
  });

  it("submits nothing on Enter for a whitespace-only body", () => {
    const { onAdd } = renderComments([]);
    const textarea = screen.getByPlaceholderText("Write a comment…");

    fireEvent.change(textarea, { target: { value: "   \n\t " } });
    fireEvent.keyDown(textarea, { key: "Enter" });

    expect(onAdd).not.toHaveBeenCalled();
  });

  it("keeps the Comment button disabled and inert while the body is whitespace-only", () => {
    const { onAdd } = renderComments([]);
    const textarea = screen.getByPlaceholderText("Write a comment…");
    const submit = screen.getByRole("button", { name: "Comment" });

    expect((submit as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(textarea, { target: { value: "   " } });
    expect((submit as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(submit);
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("submits the trimmed body from the Comment button and clears the field", () => {
    const { onAdd } = renderComments([
      comment("11111111-1111-4111-8111-111111111111", "bbbbbbbb-2222-4222-8222-222222222222", "Existing body"),
    ]);
    const textarea = screen.getByPlaceholderText("Write a comment…");
    const submit = screen.getByRole("button", { name: "Comment" });

    fireEvent.change(textarea, { target: { value: "\t button body \n" } });
    fireEvent.click(submit);

    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledWith("button body");
    expect((textarea as HTMLTextAreaElement).value).toBe("");
  });
});