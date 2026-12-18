import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

function resolveWithSrcFallback() {
  return {
    name: "resolve-src-then-root",
    enforce: "pre" as const,
    resolveId(source: string) {
      // Mirrors tsconfig's "@/*": ["./src/*", "./*"]. Vite aliases are
      // first-match, so two roots for one specifier need a resolver.
      if (!source.startsWith("@/")) return null;
      const rest = source.slice(2);
      const roots = ["./src", "."];
      for (const root of roots) {
        const abs = fileURLToPath(new URL(`${root}/${rest}`, import.meta.url));
        for (const candidate of [abs, `${abs}.ts`, `${abs}.tsx`, `${abs}/index.ts`]) {
          if (existsSync(candidate)) return candidate;
        }
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [resolveWithSrcFallback()],
  oxc: {
    jsx: { runtime: "automatic" },
  },
  test: {
    environment: "node",
    include: [
      "src/**/*.test.ts",
      "src/**/*.test.tsx",
      "lib/**/*.test.ts",
      "../../packages/shared/src/**/*.test.ts",
    ],
    globals: false,

    restoreMocks: true,

    coverage: {
      provider: "v8",
      include: ["src/lib/**", "lib/**"],
      // Measured floor on the suite as it stands today (61.51% statements,
      // 61.49% branches, 57.43% functions, 63.08% lines). Raise it along
      // with the suite; a threshold above the floor fails the build until
      // coverage grows to meet it.
      thresholds: {
        statements: 55,
        branches: 55,
        functions: 50,
        lines: 55,
      },
    },
  },

  resolve: {
    // No alias entry for "@/": the resolver plugin above is the single
    // owner of that specifier, so a competing alias cannot intercept it.
  },
});
