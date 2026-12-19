import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { desc } from "drizzle-orm";
import mysql from "mysql2/promise";
import { getDb } from "@/server/db";
import { backupRuns } from "@/server/db/schema";
import { getServerEnv } from "@/server/config/env";

const execFileAsync = promisify(execFile);

const MYSQLDUMP_PATH = "C:\\laragon\\bin\\mysql\\mysql-8.4.3-winx64\\bin\\mysqldump.exe";

const RETENTION_LIMITS: Record<"daily" | "weekly" | "monthly" | "manual", number> = {
  daily: 7,
  weekly: 4,
  monthly: 6,
  manual: 10,
};

function sha256File(filePath: string): string {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function directoryBytes(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) total += directoryBytes(full);
    else total += fs.statSync(full).size;
  }
  return total;
}

/**
 * Runs a complete local backup bundle (MySQL dump + PDFs + SHA-256 manifest),
 * prunes old bundles per retention policy (7d/4w/6m), and copies to external drive if attached.
 */
export async function runLocalBackup(params: {
  userId?: string | null;
  tier: "daily" | "weekly" | "monthly" | "manual";
  externalBackupDir?: string | null;
}) {
  const env = getServerEnv();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const tierDir = path.join(env.BACKUP_ROOT, params.tier);
  const bundleDir = path.join(tierDir, `personal-os-${params.tier}-${stamp}`);
  fs.mkdirSync(bundleDir, { recursive: true });

  const dbDumpPath = path.join(bundleDir, "database.sql");
  const pdfDestDir = path.join(bundleDir, "pdfs");
  fs.mkdirSync(pdfDestDir, { recursive: true });

  // 1. Dump MySQL database atomically using --single-transaction
  const { stdout } = await execFileAsync(
    MYSQLDUMP_PATH,
    [
      `--host=${env.DB_HOST}`,
      `--port=${env.DB_PORT}`,
      `--user=${env.DB_USER}`,
      "--single-transaction",
      "--routines",
      "--triggers",
      "--no-tablespaces",
      env.DB_NAME,
    ],
    {
      env: { ...process.env, MYSQL_PWD: env.DB_PASSWORD },
      maxBuffer: 128 * 1024 * 1024,
    },
  );
  fs.writeFileSync(dbDumpPath, stdout, "utf8");

  // 2. Copy all stored PDFs and compute SHA-256 manifest
  const pdfSrcDir = path.join(env.STORAGE_ROOT, "pdfs");
  const pdfChecksums: Record<string, string> = {};
  if (fs.existsSync(pdfSrcDir)) {
    for (const file of fs.readdirSync(pdfSrcDir)) {
      if (!file.endsWith(".pdf")) continue;
      const src = path.join(pdfSrcDir, file);
      const dst = path.join(pdfDestDir, file);
      fs.copyFileSync(src, dst);
      pdfChecksums[file] = sha256File(dst);
    }
  }

  const manifest = {
    createdAtUtc: new Date().toISOString(),
    tier: params.tier,
    database: env.DB_NAME,
    databaseSha256: sha256File(dbDumpPath),
    pdfCount: Object.keys(pdfChecksums).length,
    pdfChecksums,
  };
  const manifestPath = path.join(bundleDir, "manifest.json");
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
  const manifestSha256 = sha256File(manifestPath);
  const totalBytes = directoryBytes(bundleDir);

  // 3. Optional external USB backup copy
  let externalCopyStatus = "not_attached";
  const extRoot = params.externalBackupDir ?? process.env.BACKUP_EXTERNAL_ROOT;
  if (extRoot && fs.existsSync(extRoot)) {
    const extTarget = path.join(extRoot, params.tier, path.basename(bundleDir));
    fs.cpSync(bundleDir, extTarget, { recursive: true });
    externalCopyStatus = "copied";
  }

  // 4. Prune older bundles beyond retention limit
  const keepCount = RETENTION_LIMITS[params.tier];
  const existingBundles = fs
    .readdirSync(tierDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith("personal-os-"))
    .map((d) => d.name)
    .sort()
    .reverse();

  for (const stale of existingBundles.slice(keepCount)) {
    fs.rmSync(path.join(tierDir, stale), { recursive: true, force: true });
  }

  const db = getDb();
  const id = crypto.randomUUID();
  await db.insert(backupRuns).values({
    id,
    userId: params.userId ?? null,
    backupTier: params.tier,
    bundlePath: bundleDir,
    manifestSha256,
    totalBytes,
    externalCopyStatus,
    restoreVerifiedAt: null,
    status: "succeeded",
    errorMessage: null,
    createdAt: new Date(),
  });

  return {
    id,
    bundlePath: bundleDir,
    manifestSha256,
    totalBytes,
    pdfCount: Object.keys(pdfChecksums).length,
    externalCopyStatus,
  };
}

/**
 * Executes an automated restore drill of a backup bundle into an isolated scratch
 * database (`personal_os_restore_test`) and verifies manifest SHA-256 checksums + table counts.
 */
export async function verifyBackupRestoreDrill(bundleDir: string) {
  const manifestPath = path.join(bundleDir, "manifest.json");
  const sqlPath = path.join(bundleDir, "database.sql");
  if (!fs.existsSync(manifestPath) || !fs.existsSync(sqlPath)) {
    throw new Error(`Backup bundle incomplete: ${bundleDir}`);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
    databaseSha256: string;
    pdfChecksums: Record<string, string>;
  };

  if (sha256File(sqlPath) !== manifest.databaseSha256) {
    throw new Error("Database dump SHA-256 mismatch!");
  }

  for (const [filename, expectedHash] of Object.entries(manifest.pdfChecksums)) {
    const filePath = path.join(bundleDir, "pdfs", filename);
    if (!fs.existsSync(filePath) || sha256File(filePath) !== expectedHash) {
      throw new Error(`PDF checksum mismatch for ${filename}`);
    }
  }

  const env = getServerEnv();
  const scratchDb = "personal_os_restore_test";
  const conn = await mysql.createConnection({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    allowPublicKeyRetrieval: true,
  });

  let restoredTableCount = 0;
  try {
    await conn.query(`DROP DATABASE IF EXISTS \`${scratchDb}\``);
    await conn.query(
      `CREATE DATABASE \`${scratchDb}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );

    const dumpSql = fs.readFileSync(sqlPath, "utf8");
    const mConn = await mysql.createConnection({
      host: env.DB_HOST,
      port: env.DB_PORT,
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      database: scratchDb,
      multipleStatements: true,
      allowPublicKeyRetrieval: true,
    });
    try {
      await mConn.query(dumpSql);
    } finally {
      await mConn.end();
    }

    const [rows] = await conn.query<mysql.RowDataPacket[]>(
      `SELECT COUNT(*) AS cnt FROM information_schema.tables WHERE table_schema = ?`,
      [scratchDb],
    );
    restoredTableCount = Number(rows[0]?.cnt ?? 0);
    await conn.query(`DROP DATABASE IF EXISTS \`${scratchDb}\``);
  } finally {
    await conn.end();
  }

  return {
    verified: restoredTableCount > 0,
    restoredTableCount,
    pdfCountVerified: Object.keys(manifest.pdfChecksums).length,
  };
}

export async function listBackupRuns() {
  const db = getDb();
  return db.select().from(backupRuns).orderBy(desc(backupRuns.createdAt)).limit(25);
}
