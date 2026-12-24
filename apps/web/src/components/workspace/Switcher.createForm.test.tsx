// @vitest-environment jsdom
 import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { WorkspaceSwitcher } from "./Switcher";

afterEach(cleanup);

const baseProps = {
  workspaces: [],
  currentWorkspaceId: null,

  onSelect: vi.fn(),
  onCreate: vi.fn(),
};

describe("WorkspaceSwitcher create form", () => {
  it("hides the slug field by default and reveals it behind Custom link", () => {
    render(<WorkspaceSwitcher {...baseProps} />);

    fireEvent.click(screen.getByRole("button", { name: "Open workspace menu" }));
    fireEvent.click(screen.getByText("+ Create workspace"));

    // Only the name field is visible by default; no slug input yet.
    expect(screen.getByPlaceholderText("Workspace name")).toBeTruthy();
    expect(screen.queryByPlaceholderText("a-unique-link")).toBeNull();

    // Revealing the custom link shows the slug input.
    fireEvent.click(screen.getByText("+ Custom link"));
    expect(screen.getByPlaceholderText("a-unique-link")).toBeTruthy();
  });

  it("keeps the name field as the only required input for a normal user", () => {
    render(<WorkspaceSwitcher {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: "Open workspace menu" }));
    fireEvent.click(screen.getByText("+ Create workspace"));

    const nameInput = screen.getByPlaceholderText("Workspace name");
    fireEvent.change(nameInput, { target: { value: "My Product Team" } });

    // The slug is derived from the name for the API call, but the field
    // itself stays hidden until the user opts into a custom link.
    expect(screen.queryByPlaceholderText("a-unique-link")).toBeNull();
  });
});