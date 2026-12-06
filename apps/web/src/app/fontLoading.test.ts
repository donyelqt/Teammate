import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const LAYOUT = fileURLToPath(
  new URL("./layout.tsx", import.meta.url),
);
const GLOBALS = fileURLToPath(new URL("./globals.css", import.meta.url));

describe("root layout typography", () => {
  it("loads the font the design tokens name", () => {
    const layout = readFileSync(LAYOUT, "utf8");

    const loaded = layout.match(/from\s+"next\/font\/google"/);
    const family = layout.match(/import\s+\{\s*(\w+)\s*\}\s+from\s+"next\/font\/google"/);

    expect(loaded).not.toBeNull();
    expect(family?.[1]).toBe("Space_Grotesk");
  });

  it("binds the loaded font to the token the body reads", () => {
    const layout = readFileSync(LAYOUT, "utf8");
    const globals = readFileSync(GLOBALS, "utf8");

    const variable = layout.match(/variable:\s*"(--font-[\w-]+)"/);
    const bodyReads = /font-family:\s*var\(--font-sans\)/.test(globals);

    expect(variable?.[1]).toBeDefined();
    expect(globals).toContain(`var(${variable?.[1]})`);
    expect(bodyReads).toBe(true);
  });
});