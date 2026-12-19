import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { closeDb, getDb } from "@/server/db";
import { users, userSettings } from "@/server/db/schema";
import { runCatchUpFinalization } from "@/server/modules/execution-service";
import { DEFAULT_TIMEZONE } from "@/domain/time/timezone";
import { eq } from "drizzle-orm";

/**
 * Idempotent midnight closure & catch-up CLI script (safe for Windows Task Scheduler).
 * Time complexity: O(u * d * (a + m)). Space complexity: O(d).
 */
async function main() {
  const db = getDb();
  const owners = await db
    .select({
      id: users.id,
      email: users.email,
      timezone: userSettings.timezone,
    })
    .from(users)
    .leftJoin(userSettings, eq(userSettings.userId, users.id));

  for (const owner of owners) {
    const tz = owner.timezone ?? DEFAULT_TIMEZONE;
    const res = await runCatchUpFinalization(owner.id, tz);
    process.stdout.write(
      `Catch-up finalize for ${owner.email} (${tz}): finalized ${res.finalizedDates.length} day(s)${
        res.finalizedDates.length ? ` [${res.finalizedDates.join(", ")}]` : ""
      }.\n`,
    );
  }
}

main()
  .catch((err) => {
    console.error("Catch-up failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(() => closeDb());
