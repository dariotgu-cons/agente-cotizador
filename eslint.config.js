import js from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";

// Reglas recomendadas de ESLint y typescript-eslint, sin reglas de estilo (T-7.8).
export default tseslint.config(
  {
    ignores: ["**/node_modules/**", "**/dist/**", "**/build/**", "**/coverage/**", "**/*.d.ts", "**/drizzle/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      // Los clientes de Drizzle y los dobles de prueba usan `any` a propósito.
      "@typescript-eslint/no-explicit-any": "off",
      // Los parámetros de firmas de tipo no cuentan como variables sin uso.
      "@typescript-eslint/no-unused-vars": ["error", { args: "none", varsIgnorePattern: "^_" }],
      // Los dobles de prueba guardan `this` de la instancia simulada.
      "@typescript-eslint/no-this-alias": "off",
    },
  },
  {
    // Worklets de audio: corren en AudioWorkletGlobalScope.
    files: ["apps/web/public/*-worklet.js"],
    languageOptions: { globals: { sampleRate: "readonly", registerProcessor: "readonly", AudioWorkletProcessor: "readonly" } },
  },
);
