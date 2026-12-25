#!/usr/bin/env node
// Connect Mach with a Firstmate folder, look at the connection, or take it back.
//
//   node connect.mjs <Firstmate folder> [--port 18924]
//   node connect.mjs --check
//   node connect.mjs --undo
//
// It writes these and nothing else:
//   config/local.json                       (here)      where Firstmate is, and the port
//   data/captain.md                         (Firstmate) the rules of docs/firstmate-rules.md, between two marks
//   data/backlog.md                         (Firstmate) three empty headings, only when the file does not exist yet
//   data/mach-results/                      (Firstmate) add.mjs and an empty results.jsonl: what came of each submission
//   state/mach-inbox.check.sh, .check-trust (Firstmate) an empty check, registered with Firstmate's own command,
//                                                       so that an idle session keeps listening for the page
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, rmdirSync, statSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LOCAL_FILE, expandHome, homeProblem, readLocal } from "./lib/setup.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const FILE = process.env.DESK_LOCAL || LOCAL_FILE;
const BEGIN = "<!-- mach:begin -->", END = "<!-- mach:end -->";
const CHECK_ID = "mach-inbox", CHECK_BODY = "#!/usr/bin/env bash\n# Written by Mach (connect.mjs). It reports nothing: being registered keeps an idle session listening for notes.\nexit 0\n";
const EMPTY_BACKLOG = "## In flight\n\n## Queued\n\n## Done\n"; // what Firstmate's own scripts start a new home with
const args = process.argv.slice(2);
const say = s => console.log(s);
const fail = s => { console.error(s); process.exit(1); };

const text = p => { try { return readFileSync(p, "utf8"); } catch (e) { if (e.code === "ENOENT") return ""; throw e; } };
function write(path, body) { // through a link to the real file, and never half a file
  const real = existsSync(path) ? realpathSync(path) : path;
  const tmp = `${real}.mach-${process.pid}`;
  writeFileSync(tmp, body, { mode: existsSync(real) ? statSync(real).mode & 0o777 : 0o644 });
  renameSync(tmp, real);
}
function block(body) {
  const a = body.indexOf(BEGIN), b = body.indexOf(END);
  return a >= 0 && b > a ? [a, b + END.length] : null;
}
function fm(home, script, ...rest) { // Firstmate's own commands, never with another home from the caller's shell
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("FM_")));
  return execFileSync("/bin/bash", [join(home, "bin", script), ...rest], { env: { ...env, FM_HOME: home }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 30000 });
}
const rules = () => { const t = text(join(HERE, "docs", "firstmate-rules.md")), at = block(t); if (!at) fail("docs/firstmate-rules.md 中缺少标记，未作任何修改。"); return t.slice(...at); };
// Where the page looks for results: the same setting, with the same default, as lib/model.mjs
function resultsFile() {
  let f; try { f = JSON.parse(text(join(HERE, "config", "feedback.json"))).resultsFile; } catch {}
  return typeof f === "string" && f && !f.startsWith("/") && !f.split("/").includes("..") ? f : "data/mach-results/results.jsonl";
}
const registered = home => existsSync(join(home, "state", `${CHECK_ID}.check.sh`)) && existsSync(join(home, "state", `${CHECK_ID}.check-trust`));

function check(home) {
  const mark = ok => (ok ? "✓" : "✗");
  const own = text(join(home, "data", "captain.md")), at = block(own);
  const same = !!at && own.slice(...at) === rules();
  say(`Firstmate 文件夹  ${home}`);
  say(`${mark(same)} 规则      ${same ? "已写入 data/captain.md" : at ? "与当前版本不同，请重新运行 node connect.mjs <文件夹>" : "未写入 data/captain.md"}`);
  const reg = registered(home);
  say(`${mark(reg)} 收件监听  ${reg ? "已登记 state/mach-inbox.check.sh" : "未登记，空闲的会话可能收不到网页提交"}`);
  let ready = null;
  try { ready = JSON.parse(fm(home, "fm-inbox.sh", "ready")); } catch {}
  const on = ready && ready.can_receive === true, held = ready && ready.lock && ready.lock.state === "held";
  say(`${mark(on)} 主会话    ${on ? "在线，可以接收" : !ready ? "无法读取状态（bin/fm-inbox.sh ready 需要 python3）" : held ? "已启动，尚未进入等待。正在处理时请稍候；已经停下时，向它发送“开始值守，持续等待网页提交”" : "未启动。请在 Firstmate 文件夹中运行 claude 或 codex"}`);
  return same && reg && on;
}

function undo(home) {
  const f = join(home, "data", "captain.md"), own = text(f), at = block(own);
  if (at) { const after = own.slice(at[1]).replace(/^\n+/, ""), rest = (own.slice(0, at[0]).replace(/\n+$/, "\n") + (after && "\n" + after)).replace(/^\n+/, ""); if (rest.trim()) write(f, rest); else rmSync(f); }
  say(at ? "已从 data/captain.md 移除规则" : "data/captain.md 中没有 Mach 的规则");
  if (text(join(home, "data", "backlog.md")) === EMPTY_BACKLOG) rmSync(join(home, "data", "backlog.md"));
  const results = join(home, resultsFile()), tool = join(home, "data", "mach-results");
  rmSync(join(tool, "add.mjs"), { force: true });
  if (!text(results)) rmSync(results, { force: true }); // written results stay
  try { rmdirSync(tool); } catch {}
  if (existsSync(join(home, "state", `${CHECK_ID}.check.sh`))) { fm(home, "fm-check-unregister.sh", CHECK_ID); say("已取消收件监听"); }
  rmSync(FILE, { force: true });
  say("已删除 config/local.json");
}

function connect(home, port) {
  const f = join(home, "data", "captain.md"), own = text(f), at = block(own), add = rules();
  mkdirSync(join(home, "data"), { recursive: true });
  mkdirSync(join(home, "state"), { recursive: true });
  const next = at ? own.slice(0, at[0]) + add + own.slice(at[1]) : own.trim() ? own.replace(/\n*$/, "\n\n") + add + "\n" : add + "\n";
  if (next !== own) write(f, next);
  say(`${at ? "已更新" : "已写入"}规则：data/captain.md`);

  const b = join(home, "data", "backlog.md");
  if (!existsSync(b)) { writeFileSync(b, EMPTY_BACKLOG, { flag: "wx" }); say("已建立空的任务清单：data/backlog.md"); }

  const tool = join(home, "data", "mach-results"), results = join(home, resultsFile());
  for (const d of [tool, dirname(results)]) mkdirSync(d, { recursive: true });
  write(join(tool, "add.mjs"), text(join(HERE, "docs", "add-result.mjs")).replace(/const RESULTS_FILE = "[^"]*"/, () => `const RESULTS_FILE = ${JSON.stringify(resultsFile())}`));
  if (!existsSync(results)) writeFileSync(results, "", { flag: "wx" });
  say(`已准备处理结果文件：${resultsFile()}`);

  const c = join(home, "state", `${CHECK_ID}.check.sh`);
  if (!registered(home) || text(c) !== CHECK_BODY) {
    writeFileSync(c, CHECK_BODY, { mode: 0o700 }); chmodSync(c, 0o700);
    try { fm(home, "fm-check-register.sh", CHECK_ID); }
    catch (e) { rmSync(c, { force: true }); fail(`未能登记收件监听：${String(e.stderr || e.message).trim()}\n规则已写入，其余未完成。请确认 Firstmate 为最新版本后重试。`); }
  }
  say("已登记收件监听：state/mach-inbox.check.sh");

  const local = readLocal({ DESK_LOCAL: FILE });
  if (local.broken) fail("config/local.json 不是有效的 JSON，请修正或删除后重试。");
  mkdirSync(dirname(FILE), { recursive: true });
  write(FILE, JSON.stringify({ ...local, firstmate: home, ...(port ? { port } : {}) }, null, 2) + "\n");
  say("已保存位置：config/local.json");
  say(`\n接下来：\n  1. 在 ${home} 中启动 claude 或 codex，并发送“开始值守，持续等待网页提交”（已在运行的会话需要重新启动）\n  2. node server.mjs，然后打开 http://127.0.0.1:${port || local.port || 18924}\n  3. node connect.mjs --check 查看连接状态`);
}

const flag = args.find(a => a.startsWith("--") && a !== "--port");
const p = args.indexOf("--port"), port = p >= 0 ? Number(args[p + 1]) : 0;
if (p >= 0 && !(Number.isInteger(port) && port > 0 && port < 65536)) fail("--port 需要 1 至 65535 之间的数字。");
const given = args.find((a, i) => !a.startsWith("--") && (p < 0 || i !== p + 1));
if (flag && !["--check", "--undo"].includes(flag)) fail("用法：node connect.mjs <Firstmate 文件夹> [--port 18924] | --check | --undo");
const from = given || process.env.DESK_FM_HOME || readLocal({ DESK_LOCAL: FILE }).firstmate;
if (!from) fail("请写明 Firstmate 文件夹，例如：node connect.mjs ~/firstmate");
const home = resolve(expandHome(from));
const problem = homeProblem(home, home, { DESK_FM_HOME: home });
if (problem) fail(problem.split("\n")[0]);
if (flag === "--check") process.exitCode = check(home) ? 0 : 1;
else if (flag === "--undo") undo(home);
else connect(home, port);
