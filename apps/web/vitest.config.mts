import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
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
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@teammate/shared": fileURLToPath(
        new URL("../../packages/shared/src/index.ts", import.meta.url),
      ),
    },
  },
});
