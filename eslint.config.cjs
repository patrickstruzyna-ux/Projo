const js = require("@eslint/js");
const tsParser = require("@typescript-eslint/parser");
const tsPlugin = require("@typescript-eslint/eslint-plugin");
const reactPlugin = require("eslint-plugin-react");
const eslintConfigPrettier = require("eslint-config-prettier");

module.exports = [
  js.configs.recommended,
  {
    files: ["src/main/**/*.{ts,tsx}", "src/preload/**/*.{ts,tsx}"],
    ignores: [".webpack/**", "dist/**"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      parser: tsParser,
      parserOptions: { project: false },
      globals: { NodeJS: "readonly", __dirname: "readonly", process: "readonly", require: "readonly", setTimeout: "readonly", clearTimeout: "readonly" },
    },
    plugins: { "@typescript-eslint": tsPlugin },
    rules: {
      "no-empty": "off",
      "no-control-regex": "off",
      "no-undef": "off",
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/ban-ts-comment": "off",
    },
  },
  {
    files: ["src/renderer/**/*.{ts,tsx}"],
    ignores: [".webpack/**", "dist/**"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      parser: tsParser,
      parserOptions: { project: false },
      globals: { window: "readonly", document: "readonly", alert: "readonly" },
    },
    plugins: { react: reactPlugin, "@typescript-eslint": tsPlugin },
    rules: {
      ...reactPlugin.configs.recommended.rules,
      "react/react-in-jsx-scope": "off",
      "no-undef": "off",
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/ban-ts-comment": "off",
    },
    settings: { react: { version: "detect" } },
  },
  eslintConfigPrettier,
];
