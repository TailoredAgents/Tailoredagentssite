import pg from "pg";
const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  console.log(
    "DATABASE_URL is not configured; skipping retention maintenance.",
  );
  process.exit(0);
}
const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
try {
  await pool.query("SELECT perform_reporting_retention(), perform_assistant_retention()");
  // Private exchanges and proposal text expire independently of CRM history.
  await pool.query("DELETE FROM assistant_questions WHERE expires_at < now()");
  await pool.query("DELETE FROM assistant_work_versions WHERE created_at < now() - interval '90 days'");
  await pool.query("DELETE FROM assistant_booking_watches WHERE state IN ('booked','cancelled','done') AND due_at < now() - interval '90 days'");
  console.log("Retention maintenance completed.");
} finally {
  await pool.end();
}
