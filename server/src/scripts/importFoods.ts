import { readOff } from "../lib/foodImport/off.js";
import { saveFoods } from "../lib/foodImport/save.js";
import { readUsda, type UsdaType } from "../lib/foodImport/usda.js";
import type { ImportReport } from "../lib/foodImport/types.js";
import { prisma } from "../lib/prisma.js";

// Usage:
//   npm run import:foods -- usda --type foundation --dir "C:\data\FoodData_Central_foundation_food_csv_..."
//   npm run import:foods -- usda --type sr        --dir "...\FoodData_Central_sr_legacy_food_csv_..."
//   npm run import:foods -- usda --type fndds     --dir "...\FoodData_Central_survey_food_csv_..."
//   npm run import:foods -- off --file "...\en.openfoodfacts.org.products.csv.gz" [--min-scans 3] [--max 100000]
// Add --update to refresh foods that are already imported.

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function printReport(report: ImportReport) {
  console.log(`\n== ${report.title} ==`);
  for (const line of report.lines) console.log(`  ${line}`);
}

async function main() {
  const command = process.argv[2];
  const update = process.argv.includes("--update");

  if (command === "usda") {
    const type = arg("type") as UsdaType | undefined;
    const dir = arg("dir");
    if (!type || !["foundation", "sr", "fndds"].includes(type) || !dir) {
      console.error('Usage: import:foods -- usda --type foundation|sr|fndds --dir "<unzipped folder>"');
      process.exit(1);
    }
    const { foods, report } = await readUsda(dir, type);
    printReport(report);
    const saved = await saveFoods(foods, update);
    console.log(`  saved: ${saved.added} new, ${saved.existing} already there${update ? `, ${saved.updated} refreshed` : ""}`);
  } else if (command === "off") {
    const file = arg("file");
    if (!file) {
      console.error('Usage: import:foods -- off --file "<en.openfoodfacts.org.products.csv.gz>" [--min-scans 3] [--max 100000]');
      process.exit(1);
    }
    const { foods, report } = await readOff(file, { minScans: Number(arg("min-scans") ?? 3), max: Number(arg("max") ?? 100000) });
    printReport(report);
    const saved = await saveFoods(foods, update);
    console.log(`  saved: ${saved.added} new, ${saved.existing} already there${update ? `, ${saved.updated} refreshed` : ""}`);
  } else {
    console.error("Commands: usda | off");
    process.exit(1);
  }
}

main()
  .catch((error) => {
    console.error(`\nImport failed: ${(error as Error).message}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());