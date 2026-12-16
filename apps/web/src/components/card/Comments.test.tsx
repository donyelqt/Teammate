// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CardComment } from "@/lib/cards/commentRepository";
import { Comments } from "./Comments";

afterEach(cleanup);

const NOW = "2026-12-16T12:00:00.000Z";

function comment(
  id: string,
  authorId: string,
  body: string,
  createdAt = NOW,
): CardComment {
  return {
    id,
    card_id: "card-1",
    author_id: authorId,
    body,
    created_at: createdAt,
  };
}

function renderComments(
  comments: CardComment[],
  currentUserId: string | null = "author-111",
) {
  const onAdd = vi.fn();
  const onDelete = vi.fn();
  const view = render(
    <Comments
      cardId="card-1"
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
      comment("c-1", "author-111", "First body"),
      comment("c-2", "author-222", "Second body"),
      comment("c-3", "author-111", "Third body"),
    ]);

    const rendered = screen
      .getAllByText(/body/)
      .map((node) => node.textContent);
    expect(rendered).toEqual(["First body", "Second body", "Third body"]);
    expect(screen.queryByText("No comments yet.")).toBeNull();
  });

  it("shows the delete control only for the current user's comments", () => {
    const mine = renderComments(
      [comment("c-mine", "author-111", "My body")],
      "author-111",
    );
    expect(
      mine.getByRole("button", { name: "Delete comment" }),
    ).toBeTruthy();
    mine.unmount();

    renderComments(
      [comment("c-other", "author-222", "Their body")],
      "author-111",
    );
    expect(
      screen.queryByRole("button", { name: "Delete comment" }),
    ).toBeNull();
  });

  it("hides every delete control when the viewer is not any comment's author", () => {
    renderComments(
      [
        comment("c-1", "author-111", "My body"),
        comment("c-2", "author-222", "Their body"),
      ],
      "author-999",
    );

    expect(
      screen.queryByRole("button", { name: "Delete comment" }),
    ).toBeNull();
  });

  it("hides every delete control when no user is signed in", () => {
    renderComments([comment("c-1", "author-111", "My body")], null);

    expect(
      screen.queryByRole("button", { name: "Delete comment" }),
    ).toBeNull();
  });

  it("calls onDelete with the clicked comment's id", () => {
    const { onDelete } = renderComments([
      comment("c-1", "author-111", "First body"),
      comment("c-2", "author-111", "Second body"),
    ]);

    const [firstDelete, secondDelete] = screen.getAllByRole("button", {
      name: "Delete comment",
    });

    fireEvent.click(firstDelete!);
    fireEvent.click(secondDelete!);

    expect(onDelete.mock.calls).toEqual([["c-1"], ["c-2"]]);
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
      comment("c-1", "author-222", "Existing body"),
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