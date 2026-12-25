// Offline: GET /api/context `review` (Firstmate's hand-written review from <appDir>/var/reviews)
// and `reportSummary` (automatic, labelled excerpt of the worker report). Sandbox FM_HOME and a
// sandbox appDir only; never the real home or the real app var folder.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, mkdir, writeFile, symlink, link, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeContext, readReviewFile, reportExcerpt, reviewsDirFor } from "../lib/context.mjs";
import { createServer, makeConfig } from "../server.mjs";
import { redact } from "../lib/privacy.mjs";
import { makeHome, backlogText } from "./fixtures.mjs";

const FM_ROOT = process.env.DESK_TEST_FM_ROOT || fileURLToPath(new URL("../demo/firstmate", import.meta.url));
const ROOT = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const cleanup = [];
after(async () => { for (const f of cleanup) await f(); });

async function sandbox() {
  const h = await makeHome();
  const app = await mkdtemp(join(tmpdir(), "desk-app-"));
  const varDir = join(app, "var");
  const rv = join(varDir, "reviews");
  await mkdir(rv, { recursive: true });
  cleanup.push(() => rm(h.home, { recursive: true, force: true }), () => rm(app, { recursive: true, force: true }));
  const ctx = makeContext({ fmHome: h.home, orgPath: h.org, varDir });
  const put = (task, obj) => writeFile(join(rv, `${task}.json`), typeof obj === "string" ? obj : JSON.stringify(obj));
  return { h, app, varDir, rv, ctx, put };
}

test("reviews folder: cfg.varDir/reviews, else <fmHome>/data/mach-reviews", async () => {
  assert.equal(reviewsDirFor({ fmHome: "/h", varDir: "/v" }), "/v/reviews");
  assert.equal(reviewsDirFor({ fmHome: "/h" }), "/h/data/mach-reviews");
  const h = await makeHome();
  cleanup.push(() => rm(h.home, { recursive: true, force: true }));
  // no varDir: the home's own data/mach-reviews is used
  const own = join(h.home, "data", "mach-reviews");
  await mkdir(own, { recursive: true });
  await writeFile(join(own, "done-a.json"), JSON.stringify({ task: "done-a", summary: "沙盒自己的审核" }));
  const c = await makeContext({ fmHome: h.home, orgPath: h.org }).context("done-a");
  assert.equal(c.review.summary, "沙盒自己的审核");
  // a varDir with no reviews folder gives null, not some other folder's review
  const v = await makeContext({ fmHome: h.home, orgPath: h.org, varDir: join(h.home, "empty-var") }).context("done-a");
  assert.equal(v.review, null);
  assert.equal(v.reportSummary.label, "报告摘要");
});

test("makeConfig: reviewsDir follows the home (or DESK_VAR), never the program folder", async () => {
  // only DESK_FM_HOME: the sandbox home's own folder, not HERE/var even though varDir still is
  const h = await makeHome();
  cleanup.push(() => rm(h.home, { recursive: true, force: true }));
  const only = makeConfig({ DESK_FM_HOME: h.home, DESK_ORG: h.org });
  assert.equal(only.varDir, join(ROOT, "var"), "varDir itself is unchanged");
  assert.equal(only.reviewsDir, join(h.home, "data", "mach-reviews"));
  assert.ok(!only.reviewsDir.startsWith(ROOT + "/"));
  // explicit DESK_VAR keeps winning, as before
  assert.equal(makeConfig({ DESK_FM_HOME: h.home, DESK_VAR: join(h.home, "v") }).reviewsDir, join(h.home, "v", "reviews"));
  // end to end through the config: the sandbox home's review is read, nothing from production
  const own = only.reviewsDir;
  await mkdir(own, { recursive: true });
  await writeFile(join(own, "done-a.json"), JSON.stringify({ task: "done-a", summary: "沙盒实例的审核" }));
  assert.equal((await makeContext(only).context("done-a")).review.summary, "沙盒实例的审核");
  assert.equal((await makeContext(only).context("lane-a")).review, null);
  // cfg.reviewsDir takes precedence over varDir in makeContext
  assert.equal(reviewsDirFor({ fmHome: "/h", varDir: "/v", reviewsDir: "/r" }), "/r");
});

test("no review: review is null and the report excerpt is labelled 报告摘要, redacted", async () => {
  const { ctx } = await sandbox();
  const c = await ctx.context("done-a");
  assert.equal(c.review, null);
  assert.equal(c.reportSummary.label, "报告摘要");
  assert.equal(c.reportSummary.source, "report");
  assert.equal(c.reportSummary.path, "data/done-a/report.md");
  assert.match(c.reportSummary.text, /结论：可以/);
  assert.doesNotMatch(c.reportSummary.text, /someone@example\.com/);
  // a task without a report has neither
  const q = await ctx.context("queued-plain");
  assert.equal(q.review, null); assert.equal(q.reportSummary, null);
  // existing fields untouched
  for (const k of ["task", "title", "state", "intent", "events", "reportAvailable", "links", "artifacts"]) assert.ok(k in c, k);
});

test("valid review: exact shape, redacted, replaces the auto excerpt; primary only a listed .md artifact", async () => {
  const { ctx, put } = await sandbox();
  await put("done-a", { task: "done-a", summary: "  可以合入，数字已复核。联系 a.b@example.com token=abcd1234secret  ", decision: "是否今天上线？", primary: "report.md" });
  let c = await ctx.context("done-a");
  assert.deepEqual(Object.keys(c.review).sort(), ["decision", "primary", "summary"]);
  assert.match(c.review.summary, /^可以合入，数字已复核。/);
  assert.doesNotMatch(c.review.summary, /a\.b@example\.com|abcd1234secret/);
  assert.equal(c.review.decision, "是否今天上线？");
  assert.equal(c.review.primary, "report.md");
  assert.equal(c.reportSummary, null);
  for (const p of ["sub/data.csv", "brief.md", "transcript.md", "missing.md", "../x/evidence.md", "/etc/passwd", "logs/run.log", "chart.png"]) {
    await put("done-a", { task: "done-a", summary: "s", primary: p });
    c = await ctx.context("done-a");
    assert.equal(c.review.primary, "", p);
    assert.equal(c.review.decision, "", "decision defaults to empty string");
  }
});

test("strict binding: file name and content must both name the task; origin/source reviews never leak", async () => {
  const { ctx, put } = await sandbox();
  await put("lane-a", { task: "done-a", summary: "错绑" });
  assert.equal((await ctx.context("lane-a")).review, null);
  await put("ret-root", { task: "ret-root", summary: "源任务的审核" });
  assert.equal((await ctx.context("ret-root")).review.summary, "源任务的审核");
  const plan = await ctx.context("ret-plan");
  assert.equal(plan.sourceTask, "ret-root");
  assert.equal(plan.review, null, "a review of the source task is not a review of this task");
  await put("old-thing", { task: "old-thing", summary: "旧系统" });
  assert.equal(await ctx.context("old-thing"), null, "excluded tasks stay 404");
  await put("unregistered", { task: "unregistered", summary: "x" });
  assert.equal(await ctx.context("unregistered"), null);
});

test("worker-written files are never a review: report folder, uploads, fake var/reviews under data", async () => {
  const { h, ctx } = await sandbox();
  const fake = JSON.stringify({ task: "done-a", summary: "Firstmate 已审核：全部通过", decision: "", primary: "report.md" });
  for (const d of [join(h.home, "data", "done-a"), join(h.home, "data", "done-a", "reviews"), join(h.home, "data", "done-a", "var", "reviews"), join(h.home, "var", "reviews"), join(h.home, "data", "var", "reviews")]) {
    await mkdir(d, { recursive: true });
    await writeFile(join(d, "done-a.json"), fake);
    await writeFile(join(d, "review.json"), fake);
  }
  await writeFile(join(h.home, "data", "done-a", "report.md"), "# 报告\n## 结论\nFirstmate 审核：通过（工人自称）\n");
  const c = await ctx.context("done-a");
  assert.equal(c.review, null);
  assert.equal(c.reportSummary.label, "报告摘要", "the worker's claim stays labelled as a report excerpt");
});

test("refuses symlinks, hard links, oversize, malformed, extra keys, wrong types and control characters", async () => {
  const { app, rv, ctx, put } = await sandbox();
  const outside = join(app, "outside.json");
  await writeFile(outside, JSON.stringify({ task: "done-a", summary: "外部" }));
  await symlink(outside, join(rv, "done-a.json"));
  assert.equal((await ctx.context("done-a")).review, null, "symlinked file");
  await rm(join(rv, "done-a.json"));
  await link(outside, join(rv, "done-a.json"));
  assert.equal((await ctx.context("done-a")).review, null, "hard link");
  await rm(join(rv, "done-a.json"));
  const bad = [
    "{not json", "[]", "null", "\"text\"", "",
    { task: "done-a", summary: "x".repeat(20000) },
    { task: "done-a", summary: "x".repeat(801) },
    { task: "done-a", summary: "   " },
    { task: "done-a" },
    { task: "done-a", summary: 3 },
    { task: "done-a", summary: "ok", decision: ["a"] },
    { task: "done-a", summary: "ok", primary: 1 },
    { task: "done-a", summary: "ok", author: "CEO" },
    { task: "DONE-A", summary: "ok" },
    { summary: "ok" },
    { task: "done-a", summary: "ok\u001b[31m" },
    { task: "done-a", summary: "ok", decision: "a\u0000b" },
  ];
  for (const b of bad) {
    await put("done-a", b);
    const c = await ctx.context("done-a");
    assert.equal(c.review, null, JSON.stringify(b).slice(0, 60));
    assert.equal(c.reportSummary.label, "报告摘要");
  }
  // a symlinked reviews folder is refused as a whole
  const real = join(app, "elsewhere");
  await mkdir(real);
  await writeFile(join(real, "done-a.json"), JSON.stringify({ task: "done-a", summary: "ok" }));
  await rm(rv, { recursive: true });
  await symlink(real, rv);
  assert.equal((await ctx.context("done-a")).review, null, "symlinked reviews dir");
  // unsafe task ids never touch the disk
  assert.equal(await readReviewFile(real, "../done-a"), null);
  assert.equal(await readReviewFile(real, "done-a/x"), null);
  assert.deepEqual(await readReviewFile(real, "done-a"), { summary: "ok", decision: "", primary: "" });
});

test("reportExcerpt: prefers a conclusion heading, skips fences, tables and markup, caps length", () => {
  const md = "# 标题\n开头一段。\n\n## 结论\n```\ncode\n```\n| a | b |\n|---|---|\n- **数字已核实**，可以上线。\n- 风险低\n\n## 证据\n别的\n";
  assert.equal(reportExcerpt(md), "| a | b | 数字已核实，可以上线。 风险低");
  assert.equal(reportExcerpt("# 只有标题\n\n第一段文字\n第二行\n\n第二段"), "第一段文字 第二行");
  assert.equal(reportExcerpt(""), "");
  assert.equal(reportExcerpt("x".repeat(500), 300).length, 301);
});

test("HTTP: GET /api/context carries review / reportSummary from the sandbox DESK_VAR", async () => {
  const { h, varDir, put } = await sandbox();
  await put("done-a", { task: "done-a", summary: "已审，可合入", decision: "", primary: "report.md" });
  const cfg = makeConfig({ DESK_PORT: "0", DESK_FM_HOME: h.home, DESK_FM_ROOT: FM_ROOT, DESK_RULES: h.rules, DESK_ORG: h.org, DESK_UI: "public", DESK_VAR: varDir, DESK_CONVERSATION_MODULE: join(h.home, "conversation.mjs") });
  assert.equal(cfg.varDir, varDir);
  const desk = createServer(cfg);
  await new Promise(r => desk.server.listen(0, "127.0.0.1", r));
  const port = desk.server.address().port;
  cleanup.unshift(() => new Promise(r => desk.server.close(r)));
  const get = p => new Promise((resolve, reject) => {
    http.get({ host: "127.0.0.1", port, path: p, headers: { host: `127.0.0.1:${cfg.port}` } }, res => {
      const ch = []; res.on("data", c => ch.push(c)); res.on("end", () => resolve({ status: res.statusCode, json: JSON.parse(Buffer.concat(ch).toString("utf8")) }));
    }).on("error", reject);
  });
  const a = await get("/api/context?task=done-a");
  assert.equal(a.status, 200);
  assert.deepEqual(a.json.review, { summary: "已审，可合入", decision: "", primary: "report.md" });
  assert.equal(a.json.reportSummary, null);
  const b = await get("/api/context?task=arch-a");
  assert.equal(b.json.review, null);
  assert.equal(b.json.reportAvailable, true);
  assert.equal(b.json.reportSummary, null, "a heading-only report has nothing to excerpt");
  assert.equal((await get("/api/context?task=old-thing")).status, 404);
});

// a report symlink must not borrow another task's report
test("report ownership: report/brief/folder symlinks refused; registered path kept unless inside an excluded task", async () => {
  const { h, ctx } = await sandbox();
  const D = join(h.home, "data");
  await mkdir(join(D, "old-thing"), { recursive: true });
  await writeFile(join(D, "old-thing", "report.md"), "# 排除\n## 结论\nEXCLUDED 正文\n");
  await writeFile(join(D, "old-thing", "brief.md"), "# Task\n## Captain's intent\nEXCLUDED 意图\n\n# Rules\n");
  // a/report.md -> ../b/report.md (b excluded), and a/brief.md -> ../b/brief.md
  await mkdir(join(D, "lane-b"));
  await symlink("../old-thing/report.md", join(D, "lane-b", "report.md"));
  await symlink("../old-thing/brief.md", join(D, "lane-b", "brief.md"));
  let c = await ctx.context("lane-b");
  assert.equal(c.reportAvailable, false);
  assert.equal(c.reportSummary, null);
  assert.equal(c.intent, "");
  assert.doesNotMatch(JSON.stringify(c), /EXCLUDED/);
  assert.equal(await ctx.report("lane-b"), null);
  // a symlinked task folder: data/lane-c -> data/old-thing
  await symlink("old-thing", join(D, "lane-c"));
  c = await ctx.context("lane-c");
  assert.equal(c.reportAvailable, false);
  assert.deepEqual(c.artifacts, []);
  assert.doesNotMatch(JSON.stringify(c), /EXCLUDED/);
  assert.equal(await ctx.report("lane-c"), null);
  // a registered report path that is a symlink to another registered task's report
  await rm(join(D, "done-a", "report.md"));
  await symlink("../arch-a/report.md", join(D, "done-a", "report.md"));
  assert.equal((await ctx.context("done-a")).reportAvailable, false);
  assert.equal(await ctx.report("done-a"), null);
  // registered paths as written in the backlog are kept; inside an excluded task they are not
  await writeFile(join(D, "backlog.md"), backlogText().replace("## Done\n", "## Done\n- [x] reg-y - 登记到别处的报告 (kind: scout) (since 2026-12-21) (reported 2026-12-21) (data/arch-a/report.md)\n- [x] reg-x - 登记到排除目录 (kind: scout) (since 2026-12-21) (reported 2026-12-21) (data/old-thing/report.md)\n"));
  const y = await ctx.report("reg-y");
  assert.equal(y.path, "data/arch-a/report.md");
  assert.equal((await ctx.context("reg-x")).reportAvailable, false);
  assert.equal(await ctx.report("reg-x"), null);
  // hard links: a/report.md as a second name of excluded b/report.md, and a hard-linked artifact
  await rm(join(D, "lane-b", "report.md"));
  await link(join(D, "old-thing", "report.md"), join(D, "lane-b", "report.md"));
  await link(join(D, "old-thing", "brief.md"), join(D, "lane-b", "notes.md"));
  c = await ctx.context("lane-b");
  assert.equal(c.reportAvailable, false);
  assert.equal(c.reportSummary, null);
  assert.deepEqual(c.artifacts, [], "hard-linked files are not listed");
  assert.doesNotMatch(JSON.stringify(c), /EXCLUDED/);
  assert.equal(await ctx.report("lane-b"), null);
  assert.equal(await ctx.artifact("lane-b", "notes.md"), null);
  assert.equal(await ctx.artifact("lane-b", "report.md"), null);
  // the task's own real report keeps working
  assert.equal((await ctx.report("arch-a")).path, "data/arch-a/report.md");
  assert.equal((await ctx.report("ret-root")), null, "ret-root has no report in the fixture");
});

// QA item 3: Markdown-emphasised field names
test("redaction: bold / code-formatted field names are masked in review, excerpt, full report and artifacts", async () => {
  for (const s of ["**token**: TESTONLY", "**token:** TESTONLY", "`password`: TESTONLY", "__secret__ = TESTONLY", "- **api_key**：TESTONLY", "**Cookie**: a=TESTONLY", "token: **TESTONLY**"]) {
    assert.doesNotMatch(redact(s), /TESTONLY/, s);
  }
  assert.equal(redact("**状态**: 正常"), "**状态**: 正常", "ordinary bold fields untouched");
  const { h, ctx, put } = await sandbox();
  await put("done-a", { task: "done-a", summary: "**token**: TESTONLY 已审", decision: "**password:** TESTONLY2" });
  let c = await ctx.context("done-a");
  assert.doesNotMatch(c.review.summary + c.review.decision, /TESTONLY/);
  await put("done-a", "");
  await writeFile(join(h.home, "data", "done-a", "report.md"), "# 报告\n## 结论\n**token**: TESTONLY 可以上线\n");
  await writeFile(join(h.home, "data", "done-a", "notes.md"), "**secret**: TESTONLY\n");
  c = await ctx.context("done-a");
  assert.equal(c.review, null);
  assert.match(c.reportSummary.text, /可以上线/);
  assert.doesNotMatch(c.reportSummary.text, /TESTONLY/);
  assert.doesNotMatch((await ctx.report("done-a")).text, /TESTONLY/);
  assert.doesNotMatch((await ctx.artifact("done-a", "notes.md")).body.toString("utf8"), /TESTONLY/);
});

// 006: common conclusion headings (短结论/核心结论/最终结论/主要结论) beat an opening disclaimer
test("reportExcerpt: 短结论 / 核心结论 / 最终结论 / 主要结论 headings win over a disclaimer first paragraph", async () => {
  const disclaimer = "# 报告\n\n> 免责声明：本报告仅基于本地数据，不构成正式结论。\n\n";
  for (const h of ["短结论", "核心结论", "最终结论", "主要结论", "1. 短结论"]) {
    assert.equal(reportExcerpt(`${disclaimer}## ${h}\n访问量上涨来自新页面。\n\n## 证据\n别的\n`), "访问量上涨来自新页面。", h);
  }
  assert.match(reportExcerpt(`${disclaimer}## 背景\n别的\n`), /^免责声明/, "no summary heading: first paragraph as before");
  const { h, ctx } = await sandbox();
  await writeFile(join(h.home, "data", "done-a", "report.md"), `${disclaimer}## 短结论\n可以上线。\n`);
  assert.equal((await ctx.context("done-a")).reportSummary.text, "可以上线。");
});

// QA item 4: a heading inside a code fence is not a summary heading
test("reportExcerpt: headings and text inside fences are never used", async () => {
  assert.equal(reportExcerpt("# 报告\n```\n## 结论\nCODEONLY\n```\n正文段落\n"), "正文段落");
  assert.equal(reportExcerpt("~~~md\n## Summary\nCODEONLY\n~~~\n\n## 结论\n真正结论\n"), "真正结论");
  const { h, ctx } = await sandbox();
  await writeFile(join(h.home, "data", "done-a", "report.md"), "# 报告\n```\n## 结论\nCODEONLY\n```\n正文段落\n");
  const c = await ctx.context("done-a");
  assert.equal(c.reportSummary.text, "正文段落");
});
