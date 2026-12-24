import pg from "pg";
const { Pool } = pg;
export function createPool(connectionString) {
  return new Pool({
    connectionString,
    max: 15,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    application_name: "nursync-on-premise",
    ssl: false
  });
}
