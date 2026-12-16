// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AddCard } from "./AddCard";

afterEach(cleanup);

function renderAdding(addTitle = "") {
  const onAddChange = vi.fn();
  const onAddSubmit = vi.fn();
  const onAddCancel = vi.fn();
  const view = render(
    <AddCard
      adding
      addTitle={addTitle}
      onAddStart={vi.fn()}
      onAddChange={onAddChange}
      onAddSubmit={onAddSubmit}
      onAddCancel={onAddCancel}
    />,
  );
  return { ...view, onAddChange, onAddSubmit, onAddCancel };
}

function renderIdle() {
  const onAddStart = vi.fn();
  const onAddChange = vi.fn();
  const view = render(
    <AddCard
      adding={false}
      addTitle=""
      onAddStart={onAddStart}
      onAddChange={onAddChange}
      onAddSubmit={vi.fn()}
      onAddCancel={vi.fn()}
    />,
  );
  return { ...view, onAddStart, onAddChange };
}

describe("AddCard", () => {
  it("shows only the add-card trigger when idle", () => {
    renderIdle();

    expect(screen.getByRole("button", { name: "+ Add a card" })).toBeTruthy();
    expect(screen.queryAllByRole("button")).toHaveLength(1);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByText("Cancel")).toBeNull();
    expect(screen.queryByText("Add")).toBeNull();
  });

  it("starts adding and clears the draft when the idle trigger is clicked", () => {
    const { onAddStart, onAddChange } = renderIdle();

    fireEvent.click(screen.getByRole("button", { name: "+ Add a card" }));

    expect(onAddStart).toHaveBeenCalledTimes(1);
    expect(onAddChange).toHaveBeenCalledTimes(1);
    expect(onAddChange).toHaveBeenCalledWith("");
    expect(onAddStart.mock.invocationCallOrder[0]!).toBeLessThan(
      onAddChange.mock.invocationCallOrder[0]!,
    );
  });

  it("renders the title field with Cancel and Add actions when adding", () => {
    renderAdding();

    expect(screen.getByPlaceholderText("Enter a card title…")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add" })).toBeTruthy();
    expect(screen.queryByText("+ Add a card")).toBeNull();
  });

  it("renders the input from the controlled addTitle prop", () => {
    renderAdding("Draft title");

    expect(screen.getByRole("textbox")).toHaveProperty("value", "Draft title");
  });

  it("reports each typed keystroke with the exact field value", () => {
    const onAddChange = vi.fn();
    render(
      <AddCard
        adding
        addTitle=""
        onAddStart={() => {}}
        onAddChange={onAddChange}
        onAddSubmit={() => {}}
        onAddCancel={() => {}}
      />,
    );

    const input = screen.getByRole("textbox");
    let typed = "";
    for (const character of "Ship it") {
      typed += character;
      fireEvent.change(input, { target: { value: typed } });
    }

    expect(onAddChange.mock.calls.map((call) => call[0])).toEqual([
      "S",
      "Sh",
      "Shi",
      "Ship",
      "Ship ",
      "Ship i",
      "Ship it",
    ]);
  });

  it("submits on Enter and prevents the default key behavior", () => {
    const nativeKeyDowns: KeyboardEvent[] = [];
    const onAddSubmit = vi.fn();
    render(
      <div onKeyDownCapture={(event) => nativeKeyDowns.push(event.nativeEvent)}>
        <AddCard
          adding
          addTitle="Some title"
          onAddStart={() => {}}
          onAddChange={() => {}}
          onAddSubmit={onAddSubmit}
          onAddCancel={() => {}}
        />
      </div>,
    );

    fireEvent.keyDown(screen.getByRole("textbox"), {
      key: "Enter",
      cancelable: true,
    });

    expect(onAddSubmit).toHaveBeenCalledTimes(1);
    expect(nativeKeyDowns).toHaveLength(1);
    expect(nativeKeyDowns[0]!.defaultPrevented).toBe(true);
  });

  it("cancels on Escape", () => {
    const { onAddCancel } = renderAdding("Some title");

    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });

    expect(onAddCancel).toHaveBeenCalledTimes(1);
  });

  it("cancels when the Cancel button is clicked", () => {
    const { onAddCancel, onAddSubmit } = renderAdding("Some title");

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onAddCancel).toHaveBeenCalledTimes(1);
    expect(onAddSubmit).not.toHaveBeenCalled();
  });

  it("submits when the Add button is clicked", () => {
    const { onAddSubmit, onAddCancel } = renderAdding("Some title");

    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(onAddSubmit).toHaveBeenCalledTimes(1);
    expect(onAddCancel).not.toHaveBeenCalled();
  });

  it("submits when the title field loses focus", () => {
    const { onAddSubmit } = renderAdding("Some title");

    fireEvent.blur(screen.getByRole("textbox"));

    expect(onAddSubmit).toHaveBeenCalledTimes(1);
  });
});