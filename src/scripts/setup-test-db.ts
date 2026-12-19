import { execFileSync } from "node:child_process";
import path from "node:path";

/**
 * Applies migrations against the isolated test database (never personal_os).
 * Time complexity: O(m). Space complexity: O(1).
 */
execFileSync(
  process.execPath,
  [
    path.resolve(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs"),
    path.resolve(process.cwd(), "src", "scripts", "run-migrations.ts"),
    "--test",
  ],
  { stdio: "inherit" },
);
