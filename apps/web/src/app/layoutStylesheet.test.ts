import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const LAYOUT = fileURLToPath(new URL("./layout.tsx", import.meta.url));

describe("root layout stylesheet", () => {
  it("imports the global Tailwind stylesheet", () => {
    const layout = readFileSync(LAYOUT, "utf8");

    expect(layout).toMatch(/import\s+["']\.\/globals\.css["'];/);
  });
});
