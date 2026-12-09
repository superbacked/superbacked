import { fixupConfigRules } from "@eslint/compat"
import { FlatCompat } from "@eslint/eslintrc"
import js from "@eslint/js"
import { configs as typographyConfigs } from "@sunknudsen/typography/eslint"
import tsParser from "@typescript-eslint/parser"
import { defineConfig, globalIgnores } from "eslint/config"
import prettier from "eslint-config-prettier/flat"
import globals from "globals"

const compat = new FlatCompat({
  baseDirectory: __dirname,
  recommendedConfig: js.configs.recommended,
  allConfig: js.configs.all,
})

const eslintConfig = defineConfig([
  ...fixupConfigRules(
    compat.extends(
      "eslint:recommended",
      "plugin:import/electron",
      "plugin:import/recommended",
      "plugin:react/recommended",
      "plugin:react-hooks/recommended"
    )
  ),
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
      ecmaVersion: 2022,
      parser: tsParser,
      sourceType: "module",
    },
    settings: {
      "import/resolver": {
        typescript: {
          alwaysTryTypes: true,
          project: "./tsconfig.json",
        },
      },
      react: {
        version: "detect",
      },
    },
    rules: {
      // General code quality
      "no-console": ["warn", { allow: ["warn", "error"] }],
      "no-debugger": "warn",
      "prefer-const": "error",
      "no-var": "error",

      // No module imports a function that removes files but
      // src/utilities/archiveFiles.ts, which removes only an archive or
      // an archive’s temporary file — a wrong path anywhere else can
      // then not cost the user a file by that route. A guard against slips, not a boundary: it
      // names the functions that remove, in the modules that have them,
      // and cannot see a file replaced by a write or a rename, nor what
      // a dependency does (tar, when restoring)
      "no-restricted-imports": [
        "error",
        {
          paths: [
            "fs",
            "fs/promises",
            "node:fs",
            "node:fs/promises",
            "fs-extra",
          ].map((name) => {
            return {
              name: name,
              importNames: [
                "default",
                "emptyDir",
                "emptyDirSync",
                "emptydir",
                "emptydirSync",
                "promises",
                "remove",
                "removeSync",
                "rm",
                "rmSync",
                "rmdir",
                "rmdirSync",
                "unlink",
                "unlinkSync",
              ],
              message:
                "Remove files through src/utilities/archiveFiles.ts only.",
            }
          }),
        },
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "shell",
          property: "trashItem",
          message: "Remove files through src/utilities/archiveFiles.ts only.",
        },
      ],

      // Import organization
      "import/order": [
        "error",
        {
          groups: [
            "builtin",
            "external",
            "internal",
            ["parent", "sibling"],
            "index",
          ],
          "newlines-between": "always",
          alphabetize: {
            order: "asc",
            caseInsensitive: true,
          },
        },
      ],
      "sort-imports": ["error", { ignoreDeclarationSort: true }],
      "import/no-duplicates": "error",
      "import/no-useless-path-segments": "error",

      // React best practices
      "react/jsx-no-bind": ["warn", { allowArrowFunctions: true }],
      "react/jsx-no-leaked-render": "warn",
      // Props are sorted on each side of a spread, never across it — a
      // prop after a spread overrides it, so moving one across would
      // change what the component gets
      "react/jsx-sort-props": ["error", { ignoreCase: true }],
      "react/no-array-index-key": "warn",
      "react/self-closing-comp": "error",
      "react/prop-types": "off", // Using TypeScript
    },
  },
  ...fixupConfigRules(
    compat.extends(
      "plugin:@typescript-eslint/eslint-recommended",
      "plugin:@typescript-eslint/recommended"
    )
  ),
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        project: "./tsconfig.json",
      },
    },
    rules: {
      // Disable base rules that are replaced by TypeScript equivalents
      "no-dupe-class-members": "off",
      "no-loss-of-precision": "off",
      "no-redeclare": "off",
      "no-shadow": "off",
      "no-undef": "off",
      "no-unused-vars": "off",
      "no-use-before-define": "off",

      // Enable TypeScript-specific rules
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          varsIgnorePattern: "^_",
        },
      ],
      "@typescript-eslint/no-shadow": "warn",
      "@typescript-eslint/no-use-before-define": [
        "error",
        { functions: false, classes: true, variables: true },
      ],
      "@typescript-eslint/no-redeclare": "error",
      "@typescript-eslint/no-dupe-class-members": "error",
      "@typescript-eslint/no-loss-of-precision": "error",
      "@typescript-eslint/no-deprecated": "warn",

      // TypeScript code quality
      "@typescript-eslint/explicit-module-boundary-types": "off",
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-non-null-assertion": "warn",
      "@typescript-eslint/prefer-nullish-coalescing": "warn",
      "@typescript-eslint/prefer-optional-chain": "warn",
      // One way to import, for types and values alike — the build drops
      // an import whose names are only used as types, so `import type`
      // protects nothing (see CLAUDE.md)
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "no-type-imports" },
      ],
      // A condition says what it tests: a value that may be missing, a
      // string or a number is compared with what it must not be, as a
      // bare test also takes an empty string and zero for missing. A
      // real boolean passes as it is — nothing enforces `=== true` on
      // one, which stays a convention (see CLAUDE.md)
      "@typescript-eslint/strict-boolean-expressions": [
        "error",
        {
          allowAny: false,
          allowNullableBoolean: false,
          allowNullableNumber: false,
          allowNullableObject: false,
          allowNullableString: false,
          allowNumber: false,
          allowString: false,
        },
      ],
      "@typescript-eslint/no-floating-promises": [
        "error",
        {
          // node:test registers tests with top-level calls whose returned
          // promises the test runner itself awaits
          allowForKnownSafeCalls: [
            { from: "package", name: "suite", package: "node:test" },
            { from: "package", name: "test", package: "node:test" },
          ],
        },
      ],
      "@typescript-eslint/await-thenable": "error",
      "@typescript-eslint/no-misused-promises": [
        "error",
        {
          checksVoidReturn: false,
        },
      ],

      // Naming conventions
      "@typescript-eslint/naming-convention": [
        "warn",
        {
          selector: "variable",
          format: ["camelCase", "UPPER_CASE", "PascalCase"],
          leadingUnderscore: "allow",
        },
        {
          selector: "function",
          format: ["camelCase", "PascalCase"],
        },
        {
          selector: "typeLike",
          format: ["PascalCase"],
        },
      ],

      // React rules
      "react/react-in-jsx-scope": "off",
    },
  },
  ...typographyConfigs.markdown,
  ...typographyConfigs.json(["**/locales/**/*.json"]),
  ...typographyConfigs.jsx,
  prettier,
  // GNOME Shell extensions run inside the Shell’s GJS runtime — their
  // gi:// and resource:// module specifiers resolve nowhere else
  globalIgnores([
    ".webpack/**",
    "dist/**",
    "node_modules/**",
    "superbacked-os-bootstrap-assets/gnome-shell-extensions/**",
  ]),
])

export default eslintConfig
