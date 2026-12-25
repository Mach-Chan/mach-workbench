#!/usr/bin/env node
// Mach with invented sample data: no Firstmate, no model, no account.   node demo.mjs [port]
import { rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeDemo, FM_ROOT } from "./demo/home.mjs";

const wanted = Number(process.argv[2] || 18925);
const demo = await makeDemo();
Object.assign(process.env, { MACH_DEMO_HOME: demo.home, DESK_CLAUDE_ROOT: demo.claude, DESK_CODEX_ROOT: demo.codex });
const { createServer, makeConfig } = await import("./server.mjs");

const cfg = { ...makeConfig({ DESK_PORT: String(wanted), DESK_FM_HOME: demo.home, DESK_FM_ROOT: FM_ROOT, DESK_VAR: join(demo.home, "var"),
  DESK_LOCAL: join(demo.home, "none.json"), DESK_CONVERSATION_MODULE: fileURLToPath(new URL("./demo/conversation.mjs", import.meta.url)) }), uiDir: demo.ui };
const { server } = createServer(cfg);
function end(code = 0) { demo.stop(); rmSync(demo.home, { recursive: true, force: true }); process.exit(code); }
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => end());
server.on("error", e => { console.error(e.code === "EADDRINUSE" ? `端口 ${wanted} 已被占用，请换一个：node demo.mjs ${wanted + 1}` : e.message); end(1); });
server.listen(wanted, "127.0.0.1", () => console.log(`Mach 示例已启动：http://127.0.0.1:${wanted}\n数据均为虚构，关闭后自动删除。按 Ctrl+C 结束。`));
