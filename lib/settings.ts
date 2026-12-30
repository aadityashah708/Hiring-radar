import fs from "node:fs";
import { z } from "zod";
import { CATEGORIES } from "./rules";
export const ALL_CATEGORIES = Object.keys(CATEGORIES);
export const Settings = z.object({
  fetchIntervalMinutes: z.number().int().min(1).default(15),
  retentionDays: z.number().min(1).default(7),
  minScore: z.number().default(55),
  enabledCategories: z.array(z.string()).default(ALL_CATEGORIES),
  enabledSources: z.array(z.string()).default(["hackernews"]),
  maxResultsPerFetch: z.number().int().min(1).default(200),
  workerEnabled: z.boolean().default(true),
  retries: z.number().int().min(1).default(3),
  retryDelayMs: z.number().default(2000),
  dbPath: z.string().default("./data/hiring-engine.db"),
  targetLocations: z.array(z.string()).default([]),
});
export type Settings = z.infer<typeof Settings>;
export function loadSettings(file = "config/settings.json"): Settings {
  const raw = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  return Settings.parse(raw);
}
