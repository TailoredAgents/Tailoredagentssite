// The existing scheduled service is retained only for the privacy cleanup outbox.
// Never claim a build, request a model response, publish a preview or issue notices.
import { getDatabasePool } from "../lib/dashboard/db";
import { factoryStorageConfiguration } from "../lib/factory/build-config";
import { claimFactoryStorageCleanup, finishFactoryStorageCleanup, recoverFactoryBuilds } from "../lib/factory/build-service";
import { factoryStorage } from "../lib/factory/storage";

async function main() {
  const db = getDatabasePool();
  try {
    // Recover expired leases and discard abandoned uploads, as before.
    await recoverFactoryBuilds();
    if (!factoryStorageConfiguration()) return;
    const storage = factoryStorage();
    const limit = process.argv.includes("--once") ? 1 : 30;
    for (let i = 0; i < limit; i++) {
      const cleanup = await claimFactoryStorageCleanup();
      if (!cleanup) break;
      let success = false;
      try {
        await storage.deletePrefix(cleanup.storagePrefix);
        success = true;
      } finally {
        await finishFactoryStorageCleanup({ ...cleanup, success });
      }
    }
  } finally {
    await db.end();
  }
}

void main().catch(() => {
  console.error("Preview privacy cleanup failed. Check the database and storage configuration.");
  process.exitCode = 1;
});
