import fs from "node:fs";
import path from "node:path";

const source = path.join(process.cwd(), "out", "en", "index.html");
const target = path.join(process.cwd(), "out", "index.html");
if (!fs.existsSync(source)) {
  throw new Error("English page was not exported to out/en/index.html");
}
fs.copyFileSync(source, target);
