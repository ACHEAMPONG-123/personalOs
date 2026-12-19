import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { closeDb } from "@/server/db";
import { listBackupRuns, verifyBackupRestoreDrill } from "@/server/modules/backup-service";

async function main() {
  let targetPath = process.argv[2];
  if (!targetPath) {
    const runs = await listBackupRuns();
    targetPath = runs[0]?.bundlePath;
  }
  if (!targetPath) {
    throw new Error("No backup bundle found to verify. Run npm run backup:run first.");
  }
  const result = await verifyBackupRestoreDrill(targetPath);
  process.stdout.write(
    `Restore drill VERIFIED: ${result.restoredTableCount} tables restored, ${result.pdfCountVerified} PDF checksums matched.\n`,
  );
}

main()
  .catch((err) => {
    console.error("Restore drill failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(() => closeDb());
