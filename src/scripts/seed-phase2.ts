import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { closeDb, getDb } from "@/server/db";
import { users } from "@/server/db/schema";
import { ensureOwnerPhase2Defaults } from "@/server/db/seed-defaults";

/**
 * Seeds default Constitution v1.0 and 10 Life Domains for the existing owner account.
 * Time complexity: O(1) owner * O(10) domains. Space complexity: O(1).
 */
async function main() {
  const db = getDb();
  const rows = await db.select({ id: users.id, email: users.email }).from(users);
  if (rows.length === 0) {
    process.stdout.write("No owner account seeded yet. Run npm run auth:seed first (defaults also auto-seed on first authenticated page load).\n");
    return;
  }
  for (const owner of rows) {
    const res = await ensureOwnerPhase2Defaults(owner.id);
    process.stdout.write(
      `Seeded Phase 2 defaults for ${owner.email}: ${res.domainsCreated} domains created, constitutionCreated=${res.constitutionCreated}.\n`,
    );
  }
}

main()
  .catch((err) => {
    console.error("Phase 2 seed failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(() => closeDb());
