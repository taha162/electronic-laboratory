/* Record the present results as a named baseline. Run: npx tsx tests/baseline/write.ts <name> */
import { writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { collect } from "./step-values";

const name = process.argv[2];
if (!name) throw new Error("usage: write.ts <name>");
const commit = execSync("git rev-parse --short HEAD").toString().trim();
writeFileSync(new URL(`./${name}.json`, import.meta.url), JSON.stringify({ commit, steps: collect() }, null, 1) + "\n");
console.log(`baseline ${name} written at ${commit}`);
