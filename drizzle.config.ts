import { defineConfig } from "drizzle-kit";
import "dotenv/config";

export default defineConfig({
  schema: "./src/server/db/schema.ts",
  out: "./drizzle/migrations",
  dialect: "mysql",
  dbCredentials: {
    host: process.env.DB_HOST ?? "127.0.0.1",
    port: Number(process.env.DB_PORT ?? "3306"),
    user: process.env.DB_USER ?? "personal_os_app",
    password: process.env.DB_PASSWORD ?? "",
    database: process.env.DB_NAME ?? "personal_os",
  },
  strict: true,
  verbose: true,
});
