import fs from "node:fs";
import path from "node:path";

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "DB_PASSWORD leak", regex: /DB_PASSWORD/ },
  { label: "GOOGLE_CLIENT_SECRET leak", regex: /GOOGLE_CLIENT_SECRET/ },
  { label: "scrypt hash leak", regex: /scrypt\$\d+\$\d+\$\d+\$/ },
  { label: "private key header", regex: /-----BEGIN (RSA |EC )?PRIVATE KEY-----/ },
];

/**
 * Scans built Next.js client chunks under .next/static for accidental secret inclusion.
 * Time complexity: O(f * s). Space complexity: O(s).
 */
function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(js|css|json|html)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const staticDir = path.resolve(process.cwd(), ".next", "static");
if (!fs.existsSync(staticDir)) {
  console.error(".next/static not found. Run npm run build first.");
  process.exit(1);
}

const files = walk(staticDir);
const hits: string[] = [];

for (const file of files) {
  const content = fs.readFileSync(file, "utf8");
  for (const pattern of SECRET_PATTERNS) {
    if (pattern.regex.test(content)) {
      hits.push(`${path.relative(process.cwd(), file)}: ${pattern.label}`);
    }
  }
}

if (hits.length > 0) {
  console.error("Client bundle secret scan FAILED:\n" + hits.join("\n"));
  process.exit(1);
}
process.stdout.write(`Client bundle secret scan passed (${files.length} static assets).\n`);
