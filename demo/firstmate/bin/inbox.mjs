// The commands of Firstmate's bin/fm-inbox.sh that Mach uses: note, announce, reply, receipts, ready, drain.
// Same files under <FM_HOME>/state/inbox, same JSON. Sample data and tests only.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { basename, dirname, join } from "node:path";

const HOME = process.env.FM_HOME;
const die = (msg, code = 1) => { process.stderr.write(`fm-inbox: ${msg}\n`); process.exit(code); };
if (!HOME) die("FM_HOME is not set");
const STATE = join(HOME, "state"), BOX = join(STATE, "inbox"), HANDLED = join(BOX, "handled");
const REQ = join(BOX, ".requests"), ANN = join(BOX, ".announced"), REP = join(BOX, ".replies");
const now = () => new Date().toISOString().slice(0, 19) + "Z";
const mk = d => mkdirSync(d, { recursive: true });
const out = o => process.stdout.write(JSON.stringify(o) + "\n");
const okId = id => /^[A-Za-z0-9._-]+$/.test(id || "") && !id.includes("..");
const noteFile = id => [join(BOX, `${id}.note`), join(HANDLED, `${id}.note`)].find(existsSync) || null;
const line = body => (body.endsWith("\n") ? body : body + "\n");

function record(path) {
  const text = readFileSync(path, "utf8"), i = text.indexOf("\n--\n");
  const meta = Object.fromEntries(text.slice(0, i).split("\n").filter(l => l.includes("=")).map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
  return { meta, body: text.slice(i + 4).replace(/\n$/, "") };
}

function announce(id) {
  if (existsSync(join(ANN, id))) return true;
  const { body } = record(noteFile(id));
  try { appendFileSync(join(STATE, ".wake-queue"), `${Math.floor(Date.now() / 1000)}\tcheck\tinbox:${id}\tcheck: captain inbox note ${id} - ${body.replace(/[\n\t]/g, " ").slice(0, 100)}\n`); }
  catch { return false; }
  mk(ANN); writeFileSync(join(ANN, id), now() + "\n");
  return true;
}

function report(outcome, id, request) {
  const acknowledged = existsSync(join(HANDLED, `${id}.note`));
  const announced = acknowledged ? existsSync(join(ANN, id)) : announce(id);
  out({ schema: "fm-inbox-note.v1", outcome, id, request_id: request || null, saved: true, announced, acknowledged, path: noteFile(id) });
  process.exitCode = announced || acknowledged ? 0 : 3;
}

function note(args) {
  let request = "", rest = [...args];
  while (rest[0] === "--json" || rest[0] === "--request-id") { if (rest.shift() === "--request-id") request = rest.shift() || ""; }
  if (request && (!/^[A-Za-z0-9_:-][A-Za-z0-9._:-]{0,127}$/.test(request))) die("invalid request id");
  const body = rest[0] === "-" ? readFileSync(0, "utf8") : rest.join(" ");
  if (!body.trim()) die("refusing to queue an empty note");
  mk(BOX); mk(REQ);
  const held = request && existsSync(join(REQ, request)) ? readFileSync(join(REQ, request), "utf8").trim() : null;
  if (held) return report("replay", held, request);
  const id = `${Math.floor(Date.now() / 1000)}-${randomBytes(3).toString("hex")}`;
  // the first writer of a request id wins, also when two arrive at once
  if (request) try { writeFileSync(join(REQ, request), id + "\n", { flag: "wx" }); } catch { return setTimeout(() => report("replay", readFileSync(join(REQ, request), "utf8").trim(), request), 80); }
  const tmp = join(BOX, `.staging-${id}`);
  writeFileSync(tmp, [`id=${id}`, `at=${now()}`, "source=text", "announce_marker=1", ...(request ? [`request_id=${request}`] : []), "--", line(body)].join("\n"));
  renameSync(tmp, join(BOX, `${id}.note`));
  report("created", id, request);
}

function reply(args) {
  const [id, ...words] = args.filter(a => a !== "--json");
  if (!okId(id) || !noteFile(id)) die(`no such note: ${id}`);
  if (!words.join(" ").trim()) die("refusing to record an empty reply");
  if (existsSync(join(REP, id))) die(`reply already recorded for ${id}`);
  mk(REP);
  const seq = 1 + Math.max(0, ...readdirSync(REP).filter(f => !f.startsWith(".")).map(f => Number(record(join(REP, f)).meta.seq) || 0));
  writeFileSync(join(REP, id), [`id=${id}`, `at=${process.env.FM_DEMO_AT || now()}`, `seq=${seq}`, "--", line(words.join(" "))].join("\n"));
  process.stdout.write(`replied ${id}\n`);
}

function notes(dir, acknowledged) {
  let names = [];
  try { names = readdirSync(dir).filter(f => f.endsWith(".note") && !f.startsWith(".")); } catch {}
  return names.sort().reverse().map(f => {
    const { meta, body } = record(join(dir, f)), id = meta.id || basename(f, ".note"), r = join(REP, id);
    const rep = existsSync(r) ? record(r) : null;
    return { id, at: meta.at || null, source: meta.source || null, request_id: meta.request_id || null, body, acknowledged,
      announced: existsSync(join(ANN, id)) ? true : meta.announce_marker === "1" ? false : null,
      reply: rep ? { id, at: rep.meta.at, body: rep.body, cursor: String(rep.meta.seq).padStart(12, "0") } : null };
  });
}

const label = `${basename(dirname(HOME))}/${basename(HOME)}`;
const [cmd, ...args] = process.argv.slice(2);
if (cmd === "note") note(args);
else if (cmd === "reply") reply(args);
else if (cmd === "announce") {
  const id = args.filter(a => a !== "--json")[0];
  if (!okId(id) || !noteFile(id)) die(`no such note: ${id}`);
  report("created", id, "");
} else if (cmd === "receipts") {
  const pending = notes(BOX, false), handled = notes(HANDLED, true);
  const replies = [...pending, ...handled].map(n => n.reply).filter(Boolean).sort((a, b) => a.cursor.localeCompare(b.cursor));
  out({ schema: "fm-inbox-receipts.v1", home: label, generated: now(), pending, handled, replies, reply_cursor: replies.length ? replies.at(-1).cursor : "", omitted: [] });
} else if (cmd === "ready") {
  const on = existsSync(join(STATE, ".demo-ready"));
  out({ schema: "fm-primary-ready.v1", home: label, observed_at: now(), lock: { state: on ? "held" : "free", pid: null, live_harness: on },
    wake_consumer: { state: on ? "healthy" : "unknown", reason: on ? "supervised" : "no-watcher", beacon_age_seconds: on ? 1 : null }, posture: { state: "present" }, can_receive: on });
} else if (cmd === "drain") {
  for (const id of args.filter(a => a !== "--ack")) {
    if (!okId(id) || !existsSync(join(BOX, `${id}.note`))) die(`no such note: ${id}`);
    mk(HANDLED); renameSync(join(BOX, `${id}.note`), join(HANDLED, `${id}.note`));
  }
} else if (cmd === "status") process.stdout.write(`home     ${HOME}\n(stand-in for sample data)\n`);
else die("usage: fm-inbox.sh note|announce|reply|receipts|ready|status|drain");
