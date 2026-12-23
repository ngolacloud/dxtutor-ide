// ESLint (flat config) da UI — `npm run lint`.
//
// Todas as regras recomendadas do ESLint e do typescript-eslint são ERRO em toda a `ui-app/src` (ADR-0011, C4,
// 2026-12-23): já não há perímetro de avisos. O domínio das features leva ainda a igualdade estrita.
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";

const DOMAIN = ["ui-app/src/features/*/domain/**/*.ts"];

const recommended = [js.configs.recommended, ...tseslint.configs.recommended];

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "src-tauri/**",
      "crates/**",
      "ui-app/public/**",
      "ui/**",
      "ui-next/**",
    ],
  },
  {
    files: ["ui-app/src/**/*.ts"],
    languageOptions: { globals: { ...globals.browser } },
  },
  ...recommended.map((c) => ({ ...c, files: ["ui-app/src/**/*.ts"] })),
  {
    // docs/areas/security.md: na app, o `confirm` devolve uma promessa (sempre «sim» num `if`) e o `prompt` não existe no macOS.
    // As perguntas vão por `app/ask.ts` (askConfirm/askText) ou, para o que corre um comando, por `app/approval.ts`.
    files: ["ui-app/src/**/*.ts"],
    rules: {
      "no-restricted-globals": ["error", "confirm", "prompt", "alert"],
      "no-restricted-properties": [
        "error",
        ...["confirm", "prompt", "alert"].map((property) => ({ object: "window", property })),
      ],
    },
  },
  {
    files: ["ui-app/src/**/*.ts"],
    rules: {
      // parâmetros/variáveis prefixados com _ são intencionalmente não usados
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  { files: DOMAIN, rules: { eqeqeq: ["error", "always", { null: "ignore" }] } },
);
