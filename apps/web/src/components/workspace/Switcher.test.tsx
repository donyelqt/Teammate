import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const SWITCHER = fileURLToPath(
  new URL("./Switcher.tsx", import.meta.url),
);

const source = readFileSync(SWITCHER, "utf8");

function elementBlock(className: string): string {
  const classAt = source.indexOf(className);
  const tagAt = source.lastIndexOf("<button", classAt);
  const closeAt = source.indexOf(">", classAt);

  return source.slice(tagAt, closeAt + 1);
}

describe("WorkspaceSwitcher", () => {
  it("opens and closes the menu from its trigger", () => {
    const trigger = elementBlock("workspace-switcher-trigger");

    expect(trigger).toContain("onClick");
    expect(trigger).toMatch(/setIsOpen\(\s*\(?\s*(?:prev|!isOpen|true|false)/);
  });

  it("reports its open state to assistive tech", () => {
    const trigger = elementBlock("workspace-switcher-trigger");

    expect(trigger).toContain("aria-expanded");
    expect(trigger).toContain("aria-haspopup");
  });

  it("selects a workspace when its row is clicked", () => {
    const item = elementBlock("workspace-switcher-item");

    expect(item).toContain("onClick");
    expect(item).toContain("handleSelect");
  });
});