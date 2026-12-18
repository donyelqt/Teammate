import { describe, expect, it } from "vitest";

import { blockerNotice, composerRestore, createBlocker } from "./createGuard";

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

describe("composerRestore", () => {
  it("keeps the composer open when the repository is not ready", () => {
    const blocker = createBlocker({ ...READY, hasRepository: false });
    expect(composerRestore(blocker)).toBe("keep");
  });

  it("keeps the composer open when the session is not ready", () => {
    const blocker = createBlocker({ ...READY, hasUser: false });
    expect(composerRestore(blocker)).toBe("keep");
  });

  it("closes only once the create is actually attempted", () => {
    expect(composerRestore(createBlocker(READY))).toBe("close");
  });

  it("closes on an empty title, which is not a lost create", () => {
    expect(composerRestore(createBlocker({ ...READY, title: "  " }))).toBe("close");
  });
});
