import { backupDb } from "../lib/backup";

const dest = await backupDb();
console.log(`backup written to ${dest}`);
