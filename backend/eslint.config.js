import js from "@eslint/js";
import tseslint from "typescript-eslint";

/** A module may use another module's service, never its repository (docs/SYSTEM_ARCHITECTURE.md, section 3). */
const noForeignRepository = {
  meta: { type: "problem", schema: [], messages: { foreign: "Call the other module's service, not its repository." } },
  create: (context) => ({
    ImportDeclaration(node) {
      const own = /modules[\\/]([^\\/]+)[\\/]/.exec(context.filename)?.[1];
      const target = String(node.source.value);
      if (!target.includes(".repository")) return;
      const other = /^\.\.\/([^/.]+)\//.exec(target)?.[1] ?? /modules\/([^/]+)\//.exec(target)?.[1];
      if (other && other !== own) context.report({ node, messageId: "foreign" });
    },
  }),
};

export default tseslint.config(
  { ignores: ["dist/**", "node_modules/**", ".local/**", "src/database/types.ts"] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: { parserOptions: { projectService: { allowDefaultProject: ["eslint.config.js"] }, tsconfigRootDir: import.meta.dirname } },
    plugins: { evently: { rules: { "no-foreign-repository": noForeignRepository } } },
    rules: {
      "evently/no-foreign-repository": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "no-console": "error",
    },
  },
  { files: ["eslint.config.js"], ...tseslint.configs.disableTypeChecked },
  { files: ["scripts/**", "tests/**"], rules: { "no-console": "off" } },
  // SQL lives in repositories and shared services; HTTP stays out of services.
  {
    files: ["src/modules/**/*.service.ts", "src/modules/**/*.repository.ts", "src/shared/**"],
    rules: { "no-restricted-imports": ["error", { paths: [{ name: "express", message: "Services and repositories must not know about HTTP." }] }] },
  },
);
