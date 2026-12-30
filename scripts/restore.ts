import { restoreDb } from "../lib/backup";

const backupFile = process.argv[2];
if (!backupFile) {
  console.error("Usage: npm run db:restore -- <backup-file.db>");
  process.exit(1);
}
await restoreDb(backupFile);
console.log(`restored from ${backupFile}`);
