import fs from "node:fs";
import path from "node:path";

const root = path.join(process.cwd(), "data");

function read(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(root, relativePath), "utf8"));
}

function readDir(relativeDir, skip = () => false) {
  const directory = path.join(root, relativeDir);
  const entries = {};
  for (const name of fs.readdirSync(directory)) {
    if (!name.endsWith(".json") || name.startsWith("_") || skip(name)) continue;
    entries[name.slice(0, -".json".length)] = read(path.join(relativeDir, name));
  }
  return entries;
}

const taxYears = {};
for (const name of fs.readdirSync(path.join(root, "tax"))) {
  const full = path.join(root, "tax", name);
  if (!fs.statSync(full).isDirectory()) continue;
  taxYears[name] = readDir(path.join("tax", name));
}

const catalog = {
  examples: read("examples.json"),
  fx: read("fx/fallback.json"),
  electricity: read("col/electricity-prices.json"),
  benchmarks: read("col/benchmarks.json"),
  facts: read("places/facts.json"),
  checklist: read("checklists/items.json").items,
  portals: read("checklists/portals.json"),
  taxIndex: read("tax/index.json"),
  taxYears,
  locations: Object.values(readDir("locations")),
  col: readDir("col", (name) => name === "benchmarks.json" || name === "electricity-prices.json"),
};

const outDir = path.join(process.cwd(), "src", "generated");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "catalog.json"), JSON.stringify(catalog));
