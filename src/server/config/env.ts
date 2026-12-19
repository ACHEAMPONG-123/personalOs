import { z } from "zod";
import { isValidTimeZone } from "@/domain/time/timezone";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  APP_NAME: z.string().min(1).max(64).default("Personal OS"),
  DEFAULT_TIMEZONE: z
    .string()
    .default("Africa/Accra")
    .refine(isValidTimeZone, "DEFAULT_TIMEZONE must be a valid IANA timezone"),
  DB_HOST: z.string().min(1).default("127.0.0.1"),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_NAME: z.string().min(1).default("personal_os"),
  DB_TEST_NAME: z.string().min(1).default("personal_os_test"),
  DB_USER: z.string().min(1).default("personal_os_app"),
  DB_PASSWORD: z.string().min(1),
  ALLOWED_ORIGINS: z
    .string()
    .default(
      "https://192.168.2.209,https://personal-os.local,https://localhost,https://127.0.0.1,http://127.0.0.1:3000",
    ),
  STORAGE_ROOT: z.string().min(1).default("C:\\laragon\\data\\personal-os-storage"),
  BACKUP_ROOT: z.string().min(1).default("C:\\laragon\\data\\personal-os-backups"),
  COOKIE_SECURE: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(168),
  REAUTH_WINDOW_MINUTES: z.coerce.number().int().min(1).max(120).default(15),
});

export type ServerEnv = z.infer<typeof EnvSchema> & {
  allowedOriginsSet: ReadonlySet<string>;
};

let cachedEnv: ServerEnv | null = null;

/**
 * Parses and validates server-only environment variables once per process.
 * Throws loudly on misconfiguration — never falls back to weak defaults.
 * Time complexity: O(o) on first call where o = count of ALLOWED_ORIGINS entries; O(1) cached.
 * Space complexity: O(o).
 */
export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid server environment configuration: ${issues}`);
  }
  const origins = parsed.data.ALLOWED_ORIGINS.split(",")
    .map((o) => o.trim().toLowerCase())
    .filter(Boolean);
  cachedEnv = {
    ...parsed.data,
    allowedOriginsSet: new Set(origins),
  };
  return cachedEnv;
}

/**
 * Clears cached env (used only in automated tests).
 * Time complexity: O(1). Space complexity: O(1).
 */
export function resetServerEnvCache(): void {
  cachedEnv = null;
}
