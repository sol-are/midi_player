import nextConfig from "eslint-config-next"

const config = [
  {
    ignores: [
      "node_modules",
      "dist",
      "coverage",
      "playwright-report",
      "test-results",
      "backend/uv.lock",
    ],
  },
  ...nextConfig,
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
  {
    rules: {
      "react/display-name": "off",
      "react-hooks/preserve-manual-memoization": "off",
      "react-hooks/refs": "off",
      "react-hooks/set-state-in-effect": "warn",
    },
  },
]

export default config

