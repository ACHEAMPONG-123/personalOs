import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

/**
 * Executes ordered, forward-only SQL migrations in drizzle/migrations against MySQL 8.4.3.
 * Tracks SHA-256 checksums inside schema_migrations to detect tampered applied files.
 * Time complexity: O(m) migrations. Space complexity: O(1) per migration file.
 */
async function main() {
  const targetDb = process.argv.includes("--test")
    ? process.env.DB_TEST_NAME ?? "personal_os_test"
    : process.env.DB_NAME ?? "personal_os";

  const host = process.env.DB_HOST ?? "127.0.0.1";
  const port = Number(process.env.DB_PORT ?? "3306");
  const user = process.env.DB_USER ?? "personal_os_app";
  const password = process.env.DB_PASSWORD ?? "";

  if (!password) {
    throw new Error("DB_PASSWORD is missing in .env.local.");
  }

  const isLoopback = host === "127.0.0.1" || host === "localhost";
  const conn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    database: targetDb,
    multipleStatements: true,
    timezone: "Z",
    charset: "utf8mb4",
    ...(isLoopback ? { allowPublicKeyRetrieval: true } : {}),
  });

  try {
    await conn.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename VARCHAR(191) NOT NULL PRIMARY KEY,
        checksum CHAR(64) NOT NULL,
        applied_at DATETIME(3) NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const migDir = path.resolve(process.cwd(), "drizzle", "migrations");
    if (!fs.existsSync(migDir)) {
      process.stdout.write("No migrations directory found.\n");
      return;
    }

    const files = fs
      .readdirSync(migDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    const [appliedRows] = await conn.query<mysql.RowDataPacket[]>(
      "SELECT filename, checksum FROM schema_migrations",
    );
    const appliedMap = new Map<string, string>();
    for (const r of appliedRows) {
      appliedMap.set(String(r.filename), String(r.checksum));
    }

    let appliedCount = 0;
    for (const file of files) {
      const sqlText = fs.readFileSync(path.join(migDir, file), "utf8");
      const checksum = crypto.createHash("sha256").update(sqlText, "utf8").digest("hex");

      const existing = appliedMap.get(file);
      if (existing) {
        if (existing !== checksum) {
          throw new Error(`Migration checksum mismatch for ${file}. Applied migrations are immutable.`);
        }
        continue;
      }

      process.stdout.write(`Applying migration ${file} to ${targetDb}...\n`);
      await conn.query(sqlText);
      await conn.execute(
        "INSERT INTO schema_migrations (filename, checksum, applied_at) VALUES (?, ?, UTC_TIMESTAMP(3))",
        [file, checksum],
      );
      appliedCount++;
    }

    process.stdout.write(`Migrations complete on ${targetDb} (${appliedCount} newly applied).\n`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error("Migration failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
