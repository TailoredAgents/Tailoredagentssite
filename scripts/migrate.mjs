import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";
import { reportVisionInventory } from "./vision-inventory.mjs";

const databaseUrl = process.env.DATABASE_URL?.trim();

if (!databaseUrl) {
  console.log("DATABASE_URL is not configured; skipping dashboard migrations.");
  process.exit(0);
}

const migrationsDirectory = resolve(process.cwd(), "db", "migrations");
const migrationFiles = (await readdir(migrationsDirectory))
  .filter((file) => file.endsWith(".sql"))
  .sort((left, right) => left.localeCompare(right));

const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
const client = await pool.connect();

try {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename text PRIMARY KEY,
      applied_at timestamp with time zone NOT NULL DEFAULT now()
    )
  `);

  for (const filename of migrationFiles) {
    const existing = await client.query(
      "SELECT 1 FROM schema_migrations WHERE filename = $1",
      [filename],
    );

    if (existing.rowCount) {
      console.log(`Migration already applied: ${filename}`);
      continue;
    }

    const sql = await readFile(resolve(migrationsDirectory, filename), "utf8");
    await client.query("BEGIN");
    try {
      if (filename === "0118_sales_booking.sql" && process.env.TA_SALES_BOOKING_ENABLED === "true") {
        await client.query("SET LOCAL ta.publish_alex = 'true'");
      }
      if (filename === "0121_sales_workspace.sql" && process.env.RENDER_SERVICE_ID === "srv-db6hod8473hc739q2uo0") {
        await client.query("SET LOCAL ta.provision_sales_role = 'true'");
      }
      await client.query(sql);
      await client.query(
        "INSERT INTO schema_migrations (filename) VALUES ($1)",
        [filename],
      );
      await client.query("COMMIT");
      console.log(`Applied migration: ${filename}`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }
  // Report aggregate readiness only. No accounts, appointments, tokens or group identifiers.
  if (process.env.TA_SALES_BOOKING_ENABLED === "true") {
    const { rows: [state] } = await client.query(`SELECT
      EXISTS(SELECT 1 FROM smart_card_profiles p JOIN smart_cards c ON c.workspace_id=p.workspace_id AND c.profile_slug=p.slug
        WHERE p.slug='alex' AND p.published AND c.code='alex-personal' AND c.active) AS published,
      NOT EXISTS(SELECT 1 FROM intelligence_settings WHERE enabled) AS collection_paused,
      NOT EXISTS(SELECT 1 FROM intelligence_sources WHERE enabled AND approval_ref IS NOT NULL) AS no_authorized_sources,
      NOT EXISTS(SELECT 1 FROM intelligence_grok_connections WHERE activated_at IS NOT NULL) AS delivery_off`);
    const {rows:[role]} = await client.query("SELECT EXISTS(SELECT 1 FROM assistant_sales_installations WHERE access_scope='sales-work:write') AS provisioned, EXISTS(SELECT 1 FROM assistant_grants WHERE scopes=ARRAY['sales-work:write']::text[] AND revoked_at IS NULL) AS linked");
    const {rows:[routing]}=await client.query(`SELECT training,coalesce(verified_through>=(now() AT TIME ZONE 'America/New_York')::date AND jeffrey_user_id IS NOT NULL,false) jeffrey_reviewed FROM sales_discovery_policy WHERE workspace_id='00000000-0000-4000-8000-000000000001'`);
    console.log("TA_SALES_ROUTING " + JSON.stringify({...routing,austin_bridge_configured:process.env.TA_EDITH_FREEBUSY_ENABLED==="true" && !!process.env.TA_EDITH_FREEBUSY_ORIGIN && !!process.env.TA_EDITH_FREEBUSY_GRANT}));
    console.log("TA_SALES_ROLE " + JSON.stringify(role));
    console.log("TA_RELEASE_BOOKING " + JSON.stringify(state));
  }
  if (process.env.RENDER === "true" && process.env.VISION_INVENTORY_ENABLED !== "false") {
    await reportVisionInventory(client);
  }
} finally {
  client.release();
  await pool.end();
}
