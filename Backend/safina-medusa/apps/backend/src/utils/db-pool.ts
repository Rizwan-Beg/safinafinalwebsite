import { Pool } from "pg"

let sharedPool: Pool | null = null

export function getSharedDbPool(): Pool {
  if (!sharedPool) {
    const conn = process.env.DATABASE_URL
    if (!conn) {
      throw new Error("DATABASE_URL is not configured")
    }
    const requiresSsl =
      process.env.DATABASE_SSL === "true" ||
      /[?&]sslmode=(require|verify-ca|verify-full)/i.test(conn)

    sharedPool = new Pool({
      connectionString: conn,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
      ...(requiresSsl ? { ssl: { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false" } } : {}),
    })
  }
  return sharedPool
}
