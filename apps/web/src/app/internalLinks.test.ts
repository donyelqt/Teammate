import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL(".", import.meta.url));

function collectRoutes(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const absolute = join(dir, entry.name);

    if (entry.isDirectory()) {
      return collectRoutes(absolute);
    }

    if (entry.name !== "page.tsx" && entry.name !== "route.ts") {
      return [];
    }

    const stripped = relative(SRC, dir)
      .replaceAll("\\", "/")
      .replace(/\([^)]*\)/g, "")
      .replace(/\/page$/, "");
    const route = stripped.startsWith("/") ? stripped : `/${stripped}`;
    return route === "/" ? "/" : route;
  });
}

const ROUTES = new Set(collectRoutes(SRC));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const absolute = join(dir, entry.name);

    if (entry.isDirectory()) {
      return sourceFiles(absolute);
    }

    return /\.tsx?$/.test(entry.name) ? [absolute] : [];
  });
}

function internalHrefs(file: string): string[] {
  const source = readFileSync(file, "utf8");

  return [...source.matchAll(/href=\{?"(\/[^"]*)"\}?/g)].map(
    (match) => match[1] ?? "",
  );
}

describe("internal links", () => {
  it("every href points at a route that exists", () => {
    const dangling = sourceFiles(SRC).flatMap((file) =>
      internalHrefs(file)
        .map((href) => href.split("?")[0] ?? href)
        .filter((href) => !ROUTES.has(href))
        .map((href) => `${relative(SRC, file)} -> ${href}`),
    );

    expect(dangling).toEqual([]);
  });
});