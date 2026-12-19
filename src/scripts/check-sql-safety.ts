import fs from "node:fs";
import path from "node:path";

const FORBIDDEN_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "raw SQL string interpolation", regex: /sql\.raw\s*\(\s*`[^`]*\$\{/ },
  { label: "query string concatenation", regex: /\.query\s*\(\s*`[^`]*\$\{/ },
  { label: "dangerouslySetInnerHTML", regex: /dangerouslySetInnerHTML/ },
];

/**
 * Static safety scan ensuring no raw interpolated SQL or unsafe HTML sinks exist.
 * Time complexity: O(f * s) where f = file count, s = avg file size.
 * Space complexity: O(s).
 */
function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const files = walk(path.resolve(process.cwd(), "src"));
const violations: string[] = [];

for (const file of files) {
  if (file.endsWith("check-sql-safety.ts")) continue;
  const content = fs.readFileSync(file, "utf8");
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.regex.test(content)) {
      violations.push(`${path.relative(process.cwd(), file)}: ${rule.label}`);
    }
  }
}

if (violations.length > 0) {
  console.error("SQL/XSS safety check failed:\n" + violations.join("\n"));
  process.exit(1);
}
process.stdout.write(`SQL/XSS safety check passed across ${files.length} files.\n`);
