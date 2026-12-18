import { describe, expect, it } from "vitest";

import { blockerNotice, createBlocker } from "./createGuard";

const READY = { title: "a card", hasRepository: true, hasUser: true };

describe("createBlocker", () => {
  it("lets a ready create through", () => {
    expect(createBlocker(READY)).toBeNull();
  });

  it("blocks an empty title with no notice", () => {
    expect(blockerNotice(createBlocker({ ...READY, title: "   " }))).toBeNull();
  });

  it("names the unloaded repository so the title is not lost silently", () => {
    expect(blockerNotice(createBlocker({ ...READY, hasRepository: false }))).toMatch(
      /still loading/,
    );
  });

  it("names the missing session so the title is not lost silently", () => {
    expect(blockerNotice(createBlocker({ ...READY, hasUser: false }))).toMatch(
      /session has not loaded/,
    );
  });
});
