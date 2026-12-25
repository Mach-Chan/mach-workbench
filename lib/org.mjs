// Organisation view: department, parent/child and related tasks for Firstmate tasks.
// Inputs are real records only (task id, title, backlog Origin lines, explicit desk choice,
// registered relations with evidence). Host repository names are never used.
import { readFile } from "node:fs/promises";
import { TASK_ID_RE } from "./privacy.mjs";

export const DEPARTMENTS = ["ceo", "product", "dataops", "quality", "personal"];

export async function loadOrg(path) {
  const cfg = JSON.parse(await readFile(path, "utf8"));
  return compileOrg(cfg);
}

export function compileOrg(cfg) {
  const names = cfg.departments || {};
  for (const d of DEPARTMENTS) if (!names[d]) throw new Error(`org.json 缺部门 ${d}`);
  const rules = (cfg.rules || []).filter(r => DEPARTMENTS.includes(r.department));
  const relations = (cfg.relations || []).filter(r => TASK_ID_RE.test(r.parent || "") && TASK_ID_RE.test(r.child || "") && r.parent !== r.child);
  const exclude = ((cfg.exclude && cfg.exclude.idPatterns) || []).map(p => new RegExp(p));
  const excludeBasis = (cfg.exclude && cfg.exclude.basis) || "";

  function classify(task) {
    if (task.department && /^(?:ceo|product|dataops|quality|personal|dept-[0-9a-f]{8})$/.test(task.department)) return { department: task.department, assignmentBasis: task.departmentBasis || "提交时明确指定" };
    const tokens = new Set(String(task.id || "").split(/[-._]/));
    const title = String(task.title || "");
    for (const r of rules) {
      if ((r.idTokens || []).some(t => tokens.has(t)) || (r.titlePrefix || []).some(p => title.startsWith(p)) || (r.title || []).some(w => title.includes(w)))
        return { department: r.department, assignmentBasis: r.basis || names[r.department] };
    }
    return { department: "ceo", assignmentBasis: "无明确部门依据，CEO 待分配" };
  }

  // parent: backlog Origin (a registered task) first, then a registered relation
  function relate(tasks) {
    const ids = new Set(tasks.map(t => t.id));
    const parent = new Map();
    const basis = new Map();
    for (const t of tasks) if (t.origin && t.origin !== t.id && ids.has(t.origin)) { parent.set(t.id, t.origin); basis.set(t.id, "待办记录 Origin"); }
    for (const r of relations) if (!parent.has(r.child) && ids.has(r.parent) && ids.has(r.child)) { parent.set(r.child, r.parent); basis.set(r.child, r.evidence || "已登记关系"); }
    // break cycles
    for (const id of [...parent.keys()]) {
      const seen = new Set([id]);
      let p = parent.get(id);
      while (p) { if (seen.has(p)) { parent.delete(id); break; } seen.add(p); p = parent.get(p); }
    }
    const kids = new Map();
    for (const [c, p] of parent) { if (!kids.has(p)) kids.set(p, []); kids.get(p).push(c); }
    return { parent, kids, basis };
  }

  const isExcluded = id => exclude.some(re => re.test(id));
  return { names, classify, relate, isExcluded, excludeBasis, exclude };
}
