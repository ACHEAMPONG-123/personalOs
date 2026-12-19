import mysql from "mysql2/promise";
import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import * as schema from "./schema";
import { getServerEnv } from "@/server/config/env";

type DbInstance = MySql2Database<typeof schema>;

let pool: mysql.Pool | null = null;
let dbInstance: DbInstance | null = null;

/**
 * Returns the singleton MySQL connection pool + Drizzle ORM instance.
 * Pool size is tuned conservatively for a 7.9 GB RAM Windows laptop.
 * Enforces UTC timezone on every connection so datetimes never shift with Windows DST.
 * Time complexity: O(1) lookup after initialization.
 * Space complexity: O(poolLimit).
 */
export function getDb(): DbInstance {
  if (dbInstance) return dbInstance;
  const env = getServerEnv();
  const database = env.NODE_ENV === "test" ? env.DB_TEST_NAME : env.DB_NAME;
  const isLoopback = env.DB_HOST === "127.0.0.1" || env.DB_HOST === "localhost";

  pool = mysql.createPool({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database,
    timezone: "Z",
    // MySQL 8.4 uses caching_sha2_password; allow public key retrieval strictly on loopback.
    ...(isLoopback ? { allowPublicKeyRetrieval: true } : {}),
    waitForConnections: true,
    connectionLimit: env.NODE_ENV === "test" ? 5 : 8,
    queueLimit: 20,
    enableKeepAlive: true,
    charset: "utf8mb4",
  });

  dbInstance = drizzle({ client: pool, schema, mode: "default" });
  return dbInstance;
}

/**
 * Pings MySQL to verify live connectivity.
 * Time complexity: O(1) round-trip. Space complexity: O(1).
 */
export async function checkDbHealth(): Promise<boolean> {
  const db = getDb();
  void db;
  if (!pool) return false;
  const conn = await pool.getConnection();
  try {
    await conn.ping();
    return true;
  } finally {
    conn.release();
  }
}

/**
 * Gracefully drains and closes the MySQL pool (used in CLI scripts and tests).
 * Time complexity: O(p) where p = active connections. Space complexity: O(1).
 */
export async function closeDb(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
    dbInstance = null;
  }
}
