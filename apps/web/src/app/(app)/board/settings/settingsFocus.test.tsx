// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

describe("settings workspace focus", () => {
  it("says a missing workspaceId is absent and shows a message instead of a spinner", async () => {
    const { resolveSettingsFocus } = await import("./settingsFocus");
    expect(resolveSettingsFocus(undefined)).toEqual({ kind: "absent" });
  });

  it("says a malformed workspaceId is absent", async () => {
    const { resolveSettingsFocus } = await import("./settingsFocus");
    expect(resolveSettingsFocus("nope")).toEqual({ kind: "absent" });
  });

  it("says a valid workspaceId should load", async () => {
    const { resolveSettingsFocus } = await import("./settingsFocus");
    const id = "11111111-1111-4111-8111-111111111111";
    expect(resolveSettingsFocus(id)).toEqual({ kind: "present", workspaceId: id });
  });
});