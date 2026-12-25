// Editable organisation chart for Mach: names, order, parent, default engine, archived.
// Stored privately in var/org-state.json (atomic write, mode 600) with every saved version
// appended to var/org-history.jsonl. Editing changes only how Mach groups and labels tasks;
// it never touches permissions, roles, logins or running work.
import { readFile, writeFile, rename, appendFile, mkdir, chmod } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { clean } from "./privacy.mjs";

export const BUILTIN = ["ceo", "product", "dataops", "quality", "personal"];
export const DEPT_ID_RE = /^(?:ceo|product|dataops|quality|personal|dept-[0-9a-f]{8})$/;
const ENGINES = new Set(["auto", "claude", "codex"]);

export function defaultState(names) {
  return {
    version: 1,
    departments: BUILTIN.map(id => ({ id, name: names[id] || id, parentId: id === "ceo" ? null : "ceo", engine: "auto", archived: false })),
  };
}

function bad(msg, status = 422) { return Object.assign(new Error(msg), { status }); }

// Validate a proposed list against the current one. Returns the normalised list.
export function validateDepartments(list, current) {
  if (!Array.isArray(list) || list.length < 1 || list.length > 60) throw bad("部门列表无效");
  const out = [];
  const ids = new Set(), names = new Set();
  for (const d of list) {
    if (!d || typeof d !== "object" || Array.isArray(d)) throw bad("部门格式不正确");
    const id = String(d.id || "");
    if (!DEPT_ID_RE.test(id)) throw bad(`部门编号无效：${clean(id, 40)}`);
    if (ids.has(id)) throw bad(`部门编号重复：${id}`);
    ids.add(id);
    if (typeof d.name !== "string") throw bad("部门名称缺失");
    const name = clean(d.name, 31).replace(/\s+/g, " ").trim();
    if (name.length < 1 || name.length > 30) throw bad("部门名称应为 1–30 字");
    if (names.has(name)) throw bad(`部门名称重复：${name}`);
    names.add(name);
    const parentId = d.parentId === null || d.parentId === undefined || d.parentId === "" ? null : String(d.parentId);
    const engine = d.engine === undefined ? "auto" : String(d.engine);
    if (!ENGINES.has(engine)) throw bad("默认执行方式无效");
    if (typeof (d.archived ?? false) !== "boolean") throw bad("归档标记无效");
    out.push({ id, name, parentId, engine, archived: !!d.archived });
  }
  const by = new Map(out.map(d => [d.id, d]));
  for (const d of out) {
    if (d.parentId !== null && !by.has(d.parentId)) throw bad(`上级部门不存在：${d.parentId}`);
    if (d.parentId === d.id) throw bad("部门不能设为自身的上级");
    const seen = new Set([d.id]);
    for (let p = d.parentId; p !== null; p = by.get(p).parentId) {
      if (seen.has(p)) throw bad("上下级出现循环");
      seen.add(p);
    }
  }
  const roots = out.filter(d => d.parentId === null);
  if (!roots.length) throw bad("至少需要一个根部门");
  if (roots.some(r => r.archived)) throw bad("根部门不能归档");
  for (const d of out) if (!d.archived && d.parentId !== null && by.get(d.parentId).archived) throw bad(`“${d.name}”的上级已归档，请先调整上级或一并归档`);
  // ids are permanent: a department that existed is archived, never removed, so task history keeps its name
  for (const c of (current && current.departments) || []) if (!by.has(c.id)) throw bad(`部门“${c.name}”不能删除，请改为归档`);
  return out;
}

export function makeOrgStore({ varDir, names }) {
  const file = join(varDir, "org-state.json");
  const hist = join(varDir, "org-history.jsonl");
  let lock = Promise.resolve();

  async function read() {
    let raw;
    try { raw = await readFile(file, "utf8"); }
    catch (e) { if (e.code === "ENOENT") return defaultState(names); throw e; }
    const j = JSON.parse(raw);
    if (!Number.isInteger(j.version) || j.version < 1) throw new Error("org-state.json 版本无效");
    return { version: j.version, departments: validateDepartments(j.departments, null) };
  }

  // serialised read-check-write; version mismatch -> 409
  function save(version, departments) {
    const run = lock.then(async () => {
      const cur = await read();
      if (version !== cur.version) throw bad(`组织已在其他位置修改（当前版本 ${cur.version}），请刷新后重新修改`, 409);
      const next = { version: cur.version + 1, departments: validateDepartments(departments, cur), savedAt: new Date().toISOString() };
      await mkdir(varDir, { recursive: true, mode: 0o700 });
      const tmp = `${file}.${randomBytes(6).toString("hex")}.tmp`;
      await writeFile(tmp, JSON.stringify(next, null, 2) + "\n", { mode: 0o600 });
      await rename(tmp, file);
      await appendFile(hist, JSON.stringify(next) + "\n", { mode: 0o600 });
      await chmod(hist, 0o600).catch(() => {});
      return { version: next.version, departments: next.departments };
    });
    lock = run.catch(() => {});
    return run;
  }

  return { read, save, file };
}
