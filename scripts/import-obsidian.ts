/**
 * Moves the collection out of the Obsidian vault it was kept in before.
 *
 *   npm run import:obsidian -- "<folder with the strip notes>"           dry run
 *   npm run import:obsidian -- "<folder with the strip notes>" --write   import
 *
 * The dry run writes nothing and reports what would happen. With --write the
 * same plan is written in one transaction: every album or none. Albums that
 * are already in the app (same series and number) are skipped, so running it
 * again is safe. Run `npm run db:backup` before --write.
 *
 * Reads DATABASE_PATH like the app (default ./data/comic-shelf.db).
 */
import fs from "node:fs";
import path from "node:path";

import { createDb } from "@/db/client";
import { planVaultImport, writeVaultImport, type VaultPlan } from "@/lib/obsidian";

const args = process.argv.slice(2);
const write = args.includes("--write");
const folder = args.find((a) => !a.startsWith("--"));

if (!folder) {
  console.error('Gebruik: npm run import:obsidian -- "<map met strips>" [--write]');
  process.exit(1);
}
const dir = path.resolve(folder);
if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
  console.error(`Map niet gevonden: ${dir}`);
  process.exit(1);
}

const notes = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith(".md"))
  .sort((a, b) => a.localeCompare(b, "nl"))
  .map((file) => ({ file, text: fs.readFileSync(path.join(dir, file), "utf8") }));

const dbPath = path.resolve(process.env.DATABASE_PATH ?? "./data/comic-shelf.db");
const db = createDb(dbPath);
const plan = planVaultImport(db, notes);

report(plan);

if (!write) {
  console.log(`\nProefdraai: er is niets weggeschreven. Draai opnieuw met --write om ${plan.create.length} albums toe te voegen.`);
} else if (plan.errors.length > 0) {
  console.log("\nNiets weggeschreven: los eerst de fouten op.");
  process.exit(1);
} else {
  const { created } = writeVaultImport(db, plan);
  console.log(`\n${created} albums toegevoegd.`);
}

function report(p: VaultPlan) {
  const owned = p.create.filter((c) => c.data.owned === "yes").length;
  const read = p.create.filter((c) => c.data.readStatus === "read").length;
  const line = (label: string, value: string | number) => console.log(`  ${label.padEnd(26)} ${value}`);

  console.log(`Vault:    ${dir} (${notes.length} notities)`);
  console.log(`Database: ${dbPath}\n`);
  line("Nieuwe albums", p.create.length);
  line("  waarvan in bezit", owned);
  line("  waarvan gezocht", p.create.length - owned);
  line("  waarvan gelezen", read);
  line("Al in de app", p.existing.length);
  line("Fouten", p.errors.length);
  line("Overgeslagen (geen strip)", p.skipped.length);
  line("Nieuwe reeksen", p.newSeries.length);
  line("Nieuwe auteurs/tekenaars", p.newPeople.length);
  line("Nieuwe genres", `${p.newGenres.length}${p.newGenres.length ? ` (${p.newGenres.join(", ")})` : ""}`);

  if (p.errors.length > 0) {
    console.log("\nFouten:");
    for (const e of p.errors) for (const m of e.messages) console.log(`  ${e.file}: ${m}`);
  }
  if (p.skipped.length > 0) {
    console.log("\nOvergeslagen notities (geen strip, niet overgezet):");
    for (const k of p.skipped) console.log(`  ${k.file}: ${k.reason}`);
  }
  if (p.ignored.length > 0) {
    console.log("\nOvergeslagen velden (niet overgezet):");
    for (const i of p.ignored) console.log(`  ${i.file}: ${i.fields.join(", ")}`);
  }
}
