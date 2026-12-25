// Where the Firstmate folder and the port come from, and what to say when the folder is not right.
// The environment (DESK_FM_HOME, DESK_PORT) wins over config/local.json; `node connect.mjs` writes that file.
import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const LOCAL_FILE = join(ROOT, "config", "local.json");
export const NO_HOME = "/firstmate-folder-not-set";

export function expandHome(p) {
  const s = String(p || "").trim();
  return s === "~" ? homedir() : s.startsWith("~/") ? join(homedir(), s.slice(2)) : s;
}

export function readLocal(env = process.env, file = env.DESK_LOCAL || LOCAL_FILE) {
  let text;
  try { text = readFileSync(file, "utf8"); } catch { return {}; }
  try {
    const j = JSON.parse(text);
    return j && typeof j === "object" && !Array.isArray(j) ? j : {};
  } catch { return { broken: true }; }
}

const isFile = p => { try { return statSync(p).isFile(); } catch { return false; } };
const isDir = p => { try { return statSync(p).isDirectory(); } catch { return false; } };

// null when the folder can be used, else what is wrong and what to set (shown to the person who starts Mach)
export function homeProblem(home, root = home, env = process.env) {
  const how = ["请指定 Firstmate 文件夹，任选一种方式：",
    "  node connect.mjs ~/firstmate                    写入 config/local.json，并完成连接",
    "  DESK_FM_HOME=~/firstmate node server.mjs        只对这一次启动有效",
    "没有 Firstmate 时，可以先看示例：node demo.mjs"].join("\n");
  if (readLocal(env).broken && !env.DESK_FM_HOME) return `config/local.json 不是有效的 JSON，请修正或删除后重试。\n${how}`;
  if (home === NO_HOME) return `尚未指定 Firstmate 文件夹。\n${how}`;
  if (!isDir(home)) return `找不到 Firstmate 文件夹：${home}\n${how}`;
  if (!isFile(join(root, "bin", "fm-inbox.sh"))) return `这个文件夹不是 Firstmate（缺少 bin/fm-inbox.sh）：${root}\n${how}`;
  return null;
}
