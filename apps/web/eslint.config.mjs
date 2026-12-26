import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({
  baseDirectory: dirname(fileURLToPath(import.meta.url)),
});

const noPublicSecretRule = {
  create(context) {
    const source = context.sourceCode ?? context.getSourceCode();

    return {
      Program() {
        const pattern = /NEXT_PUBLIC_[A-Z0-9_]*(SERVICE_ROLE|SECRET|PRIVATE|PASSWORD|DEMO_EMAIL)[A-Z0-9_]*/g;

        for (const match of source.getText().matchAll(pattern)) {
          const start = match.index ?? 0;
          const end = start + match[0].length;
          const loc = source.getLocFromIndex(start);

          context.report({
            loc: {
              start: loc,
              end: source.getLocFromIndex(end),
            },
            message:
              "A secret must never carry the NEXT_PUBLIC_ prefix. " +
              "The service-role key bypasses all RLS policies (ADR-0005).",
          });
        }
      },
    };
  },
};

const config = [
  {
    ignores: [".next/**", "next-env.d.ts", "out/**"],
  },

  ...compat.extends("next/core-web-vitals", "next/typescript"),

  {
    plugins: {
      teammate: {
        rules: {
          "no-public-secret": noPublicSecretRule,
        },
      },
    },
    rules: {
      "teammate/no-public-secret": "error",

      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message:
            "Read NEXT_PUBLIC_* through src/lib/env.ts so the contract is validated in one place.",
        },
      ],

      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "no-console": ["warn", { allow: ["warn", "error"] }],
    },
  },

  {
    files: ["src/lib/env.ts", "src/lib/auth/demoCredentials.ts"],
    rules: {
      "no-restricted-properties": "off",
    },
  },
];

export default config;
