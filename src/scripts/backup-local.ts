import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { closeDb } from "@/server/db";
import { runLocalBackup } from "@/server/modules/backup-service";

async function main() {
  const tierArg = process.argv[2];
  const tier =
    tierArg === "weekly" || tierArg === "monthly" || tierArg === "manual" ? tierArg : "daily";
  const result = await runLocalBackup({ tier });
  process.stdout.write(
    `Backup succeeded (${tier}): ${result.bundlePath} (${result.totalBytes} bytes, ${result.pdfCount} PDFs, external=${result.externalCopyStatus})\n`,
  );
}

main()
  .catch((err) => {
    console.error("Backup failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(() => closeDb());
