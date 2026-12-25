// Offline fixtures: a sandbox Firstmate home. Never the real home.
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const enc = (s) => "fm-hold-v1:" + Buffer.from(s, "utf8").toString("base64");

export function today() {
  const d = new Date(); const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const isoAgo = (h) => new Date(Date.now() - h * 3600e3).toISOString().slice(0, 19) + "Z";
export const HOLD_LIVE_AT = isoAgo(2);

export function backlogText() {
  return [
    "# Backlog", "",
    "## In flight",
    "- [ ] lane-a - 月度小结（含括号 (测试)） (repo: demo-app) (kind: scout) (since 2026-12-21)",
    "- [ ] lane-b - 首页原型改版 (repo: demo-site) (kind: scout) (since 2026-12-21)",
    "- [ ] lane-c - 刚派出的任务 (kind: scout) (since 2026-12-21)",
    "- [ ] ret-root - 备份中断核查 (kind: scout) (since 2026-12-21)",
    "- [ ] weekly-data-x - 本期月报数据 (kind: scout) (since 2026-12-21)",
    "- [ ] weekly-qa-x - 月报独立复核 (kind: scout) (since 2026-12-21)",
    "- [ ] old-thing - 旧系统的事 (kind: scout) (since 2026-12-21)",
    `- [ ] lane-held - 在做但等本人 (since 2026-12-15) (hold: ${enc("要不要合入？A 合 B 不合")}) (hold-kind: captain)`,
    "  Captain hold set: 2026-12-15T02:53:40Z",
    "## Queued",
    `- [ ] call-live - 选方案 (kind: captain) (since 2026-12-09) (hold: ${enc("A 还是 B？<script>alert(1)</script> token=abcd1234secret 见 https://docs.example.com/doc/abc")}) (hold-kind: captain)`,
    `  Captain hold set: ${HOLD_LIVE_AT}`,
    "  Captain hold origin: lane-a",
    `- [ ] ret-plan - 备份补齐规则 (kind: captain) (since ${today()}) (hold: ${enc("分批补还是一次补？")}) (hold-kind: captain)`,
    `  Captain hold set: ${isoAgo(1)}`,
    "  Captain hold origin: ret-root",
    "  Origin: ret-root",
    `- [ ] call-later - 以后再说 (kind: captain) (since 2026-12-09) (hold: ${enc("下周再定")}) (hold-kind: captain) (hold-until: 2099-01-01)`,
    `- [ ] call-moot - 旧审阅处理 (kind: captain) (since ${today()}) (hold: ${enc("旧复核怎么办")}) (hold-kind: captain)`,
    `- [ ] call-noevidence - 证据缺失的待定 (kind: captain) (since ${today()}) (hold: ${enc("要不要继续")}) (hold-kind: captain)`,
    `  Captain hold set: ${isoAgo(3)}`,
    `- [ ] old-auth - 旧系统授权 (kind: captain) (since ${today()}) (hold: ${enc("请登录")}) (hold-kind: captain)`,
    `  Captain hold set: ${isoAgo(1)}`,
    `- [ ] call-old - 很久以前的待定 (kind: captain) (since 2026-09-18) (hold: ${enc("旧问题")}) (hold-kind: captain)`,
    "  Captain hold set: 2026-09-18T01:00:00Z",
    "- [ ] plain-hold - 纯文本持有 (since 2026-09-18) (hold: 原文写的是周末照常开放。) (hold-kind: captain)",
    "- [ ] other-hold - 等外部的事 (since 2026-09-18) (hold: 等外部) (hold-kind: external)",
    "- [ ] queued-plain - 普通排队 (since 2026-09-18)",
    "",
    "## Done",
    "- [x] done-a - 已完成的事 (kind: scout) (since 2026-12-21) (reported 2026-12-21) (data/done-a/report.md)",
    "",
  ].join("\n");
}

export const ORG = {
  departments: { ceo: "CEO 统筹", product: "产品部", dataops: "数据与运营部", quality: "质量管理部", personal: "个人事务组" },
  rules: [
    { department: "quality", idTokens: ["qa", "review"], titlePrefix: ["验收", "复核"], title: ["独立复核"], basis: "复核归质量" },
    { department: "personal", idTokens: ["planner"], title: ["手账"], basis: "个人工具" },
    { department: "dataops", idTokens: ["ret", "weekly"], title: ["月报", "月度", "备份"], basis: "月报与备份归数据" },
    { department: "product", idTokens: ["proto"], title: ["原型", "首页"], basis: "原型归产品" },
  ],
  relations: [{ parent: "weekly-data-x", child: "weekly-qa-x", evidence: "测试登记" }],
  exclude: { idPatterns: ["^old-"], basis: "旧系统" },
};

export async function makeHome({ badLane = false } = {}) {
  const home = await mkdtemp(join(tmpdir(), "desk-home-"));
  const S = join(home, "state"), D = join(home, "data");
  for (const d of [S, join(D, "done-a", "sub"), join(D, "done-a", "logs"), join(D, "ret-root"), join(D, "arch-a"), join(D, "x"), join(D, "unregistered"), join(home, "config"), join(S, "lane-a.inbox", "handled")]) await mkdir(d, { recursive: true });
  await writeFile(join(D, "backlog.md"), backlogText());
  await writeFile(join(D, "done-archive.md"), "## Archived 2026-12-09\n- [x] arch-a - 归档的老任务 (kind: scout) (since 2026-12-01) (reported 2026-12-02) (data/arch-a/report.md)\n");
  await writeFile(join(D, "arch-a", "report.md"), "# 归档报告\n");
  await writeFile(join(D, "unregistered", "report.md"), "# 不该被读到\n");
  await writeFile(join(D, "done-a", "report.md"), "# 报告\n联系人 someone@example.com\n结论：可以。链接 https://example.org/result\n");
  await writeFile(join(D, "done-a", "chart.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  await writeFile(join(D, "done-a", "page.html"), "<script>alert(1)</script>");
  await writeFile(join(D, "done-a", "brief.md"), "内部简报");
  await writeFile(join(D, "done-a", "secret.env"), "TOKEN=x");
  await writeFile(join(D, "done-a", "logs", "run.log"), "内部日志");
  await writeFile(join(D, "done-a", "sub", "data.csv"), "a,b\n1,2\npassword=hunter22\n");
  await writeFile(join(D, "done-a", "transcript.md"), "原始对话");
  await writeFile(join(D, "ret-root", "brief.md"), [
    "You are a crewmate.", "", "# Task", "## Captain's intent", "查清备份定时为什么中断，看下游影响", "", "## Firstmate spec",
    "脚本一律先用写文件工具落成文件，再用一条单一用途命令执行，禁止 heredoc、内联多行脚本、串接多用途。只读核查。", "", "# Rules", "- internal",
  ].join("\n"));
  await writeFile(join(D, "x", "evidence.md"), "旧复核已取消的证据\n");
  await writeFile(join(S, "lane-a.inbox", "handled", "001.msg"), "schema=fm-task-inbox.v1\nat=2026-12-21T10:00:00Z\nbody-terminator=1\n--\n脚本先用写文件工具落成文件，再单一用途命令执行。补充：数据段只写已核实数字。\n");
  await writeFile(join(S, "lane-a.meta"), "harness=codex\nmodel=gpt-6.3-astra\nkind=scout\nsecret_thing=should-not-leak\n");
  const filler = Array.from({ length: 500 }, (_, i) => `working [at=${1797848000 + i}]: 第 ${i} 步`);
  await writeFile(join(S, "lane-a.status"), [
    "needs-decision [key=early] [at=1797847000]: 很早提出、500 行之前的提问",
    ...filler,
    "needs-decision [key=scope] [at=1797849100]: 口径选 A 还是 B",
    "resolved [key=scope] [at=1797849200]: answered: A",
    "needs-decision [key=window] [at=1797849300]: 缺口窗口怎么标",
    "blocked [key=infra] [at=1797849350]: 守护进程拒绝连接（内部阻塞）",
    "working [at=1797849400]: 继续出稿 \u001b[31mred\u001b[0m",
  ].join("\n") + "\n");
  await writeFile(join(S, "lane-b.status"), "working [at=1797849000]: 开始\nneeds-decision [key=q] [at=1797849100]: 选哪个\nresolved [key=q] [at=1797849200]: answered\n");
  await writeFile(join(S, "lane-b.meta"), "harness=claude\n");
  await writeFile(join(S, "lane-c.meta"), "harness=codex\nmodel=gpt-6.3\n");
  await writeFile(join(S, "ret-root.status"), "working [at=1797849000]: 核查\nneeds-decision [key=calls] [at=1797849100]: 分批补还是一次补？\ncaptain-held [key=calls] [at=1797849150]: tracked by ret-plan\n");
  await writeFile(join(S, "old-thing.status"), "needs-decision [key=z] [at=1797849100]: 旧系统的决定\n");
  if (badLane) await mkdir(join(S, "zz-bad.status"));
  const rules = join(home, "config", "verify-rules.json");
  await writeFile(rules, JSON.stringify({ rules: [
    { task: "call-moot", fact: "evidence-file", evidence: "data/x/evidence.md", text: "已有证据" },
    { task: "call-noevidence", fact: "evidence-file", evidence: "data/x/missing.md", text: "x" },
    { task: "old-auth", fact: "evidence-file", evidence: "data/x/missing.md", text: "x" },
  ] }));
  const org = join(home, "config", "org.json");
  await writeFile(org, JSON.stringify(ORG));
  return { home, rules, org };
}
