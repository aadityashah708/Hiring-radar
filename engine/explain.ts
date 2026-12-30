import { evaluate, extract } from "../lib/engine";
import { loadSettings } from "../lib/settings";

const text = process.argv.slice(2).join(" ");
if (!text) {
  console.error('Usage: npm run explain -- "<post text>"');
  process.exit(1);
}

const cfg = loadSettings();
const ev = evaluate(text, cfg.minScore);
const ex = extract(text);

const pad = (s: string) => `  - ${s}`;
console.log(`\ninput: ${text}\n`);
console.log(`accepted: ${ev.accepted}`);
console.log(`score:    ${ev.score} (minimum ${cfg.minScore})`);
console.log(`categories: ${ev.categories.join(", ") || "(none)"}`);
console.log(`matched:    ${ev.matched.join(", ") || "(none)"}`);
console.log(`reasons:`);
ev.reasons.forEach((r) => console.log(pad(r)));
console.log(`rejections:`);
ev.rejections.forEach((r) => console.log(pad(r)));
console.log(`extraction:`);
console.log(pad(`title:        ${ex.title ?? null}`));
console.log(pad(`company:      ${ex.company ?? null}`));
console.log(pad(`location:     ${ex.location ?? null}`));
console.log(pad(`workMode:     ${ex.workMode ?? null}`));
console.log(pad(`experience:   ${ex.experience ?? null}`));
console.log(pad(`salary:       ${ex.salary ?? null}`));
console.log(pad(`application:  ${ex.applicationUrl ?? null}`));
console.log("");
