// Record what came of a submission, so that the Mach page can show it.
// connect.mjs copies this file to data/mach-results/add.mjs in the Firstmate folder and enters the
// place of the results from config/feedback.json (resultsFile) below.
//
//   node data/mach-results/add.mjs <收件编号> <doing|done|none|failed> "<一句话，不超过 60 字>"
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RESULTS_FILE = "data/mach-results/results.jsonl"; // relative to the Firstmate folder
const home = dirname(dirname(dirname(fileURLToPath(import.meta.url)))), inbox = join(home, "state", "inbox");
const [note = "", state = "", ...words] = process.argv.slice(2), text = words.join(" ").replace(/\s+/g, " ").trim();
const stop = s => { console.error(s); process.exit(1); };
if (!/^[0-9]{6,12}-[A-Za-z0-9]{3,16}$/.test(note)) stop("收件编号无效");
const file = [join(inbox, `${note}.note`), join(inbox, "handled", `${note}.note`)].find(existsSync);
if (!file) stop(`没有这条收件：${note}`);
if (!["doing", "done", "none", "failed"].includes(state)) stop("状态只能是 doing、done、none 或 failed");
if (!text || [...text].length > 60) stop("结果需要 1 至 60 个字");
const task = /^事项：([a-z0-9][a-z0-9._-]{0,79})$/m.exec(readFileSync(file, "utf8"));
appendFileSync(join(home, RESULTS_FILE), JSON.stringify({ note, ...(task ? { task: task[1] } : {}), state, text, at: new Date().toISOString() }) + "\n");
console.log("已记录");
