// Text hygiene for everything the desk shows or forwards.
// - clean(): drop control characters and terminal escape sequences, cap length.
// - redact(): mask secrets and personal identifiers before display.

const ANSI = /\u001b\[[0-9;?]*[ -\/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]/g;
const CTRL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u0080-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g;

export function clean(text, max = 4000) {
  if (typeof text !== "string") return "";
  let t = text.replace(ANSI, "").replace(/\r\n?/g, "\n").replace(CTRL, "");
  if (t.length > max) t = t.slice(0, max) + "…";
  return t;
}

const RULES = [
  // private keys / bearer tokens / common API key shapes
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "［已隐藏私钥］"],
  [/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+\/=-]{12,}/gi, "［已隐藏凭证］"],
  [/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}\b/g, "［已隐藏密钥］"],
  [/\b(?:ghp|gho|ghu|ghs|ghr|github_pat|glpat|xox[abpr])[-_][A-Za-z0-9_-]{16,}\b/g, "［已隐藏令牌］"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "［已隐藏密钥］"],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, "［已隐藏令牌］"],
  // whole cookie headers: every name=value pair after the header name (quoted values may
  // carry escaped quotes or be cut off before their closing quote)
  [/((?:^|[\s"'{,\\])[*_`~]*(?:set-)?cookie\\?["']?[*_`~]*\s*[=:：]\s*)(?:\\?"(?:[^"\\\n]|\\.)*(?:"|$)|[^\n]*)/gim, "$1［已隐藏］"],
  // key/value secrets in prose, env, query or JSON ("password": "x y", "a\"b", or a value
  // truncated before its closing quote) — the whole value is masked. Markdown emphasis around
  // the name or after the separator (**token**: x, **token:** x, `token`: x) does not hide it.
  [/((?:^|[^A-Za-z0-9_])[*_`~]*\\?["']?(?:password|passwd|pwd|passphrase|secret|client[_-]?secret|token|access[_-]?token|refresh[_-]?token|id[_-]?token|api[_-]?key|access[_-]?key|private[_-]?key|session(?:[_-]?id)?|sid|auth(?:orization)?|credential)s?\\?["']?[*_`~]*\s*[=:：][*_`~]*\s*)(?:\\?"(?:[^"\\\n]|\\.)*(?:\\?"|$)|'(?:[^'\\\n]|\\.)*(?:'|$)|[^\s"'，,；;&}]+)/gim, "$1［已隐藏］"],
  // URL credentials and secret-looking query params
  [/(https?:\/\/)[^\s\/@:]+:[^\s\/@]+@/gi, "$1［已隐藏］@"],
  [/([?&](?:token|key|sig|signature|code|secret|access_token|auth)=)[^&\s#]+/gi, "$1［已隐藏］"],
  // personal identifiers
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "［邮箱已隐藏］"],
  [/(?<![0-9])1[3-9][0-9]{9}(?![0-9])/g, "［手机号已隐藏］"],
  [/(?<![0-9A-Za-z])[1-9][0-9]{5}(?:19|20)[0-9]{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12][0-9]|3[01])[0-9]{3}[0-9Xx](?![0-9A-Za-z])/g, "［证件号已隐藏］"],
  // long opaque blobs (hex / base64) that are usually secrets or noise
  [/\b[A-Fa-f0-9]{48,}\b/g, "［长串已隐藏］"],
  [/(?<![A-Za-z0-9+\/])[A-Za-z0-9+\/]{80,}={0,2}(?![A-Za-z0-9+\/=])/g, "［长串已隐藏］"],
];

export function redact(text, max = 4000) {
  let t = clean(text, max * 2);
  for (const [re, rep] of RULES) t = t.replace(re, rep);
  if (t.length > max) t = t.slice(0, max) + "…";
  return t;
}

// Strict identifiers used across the desk.
export const TASK_ID_RE = /^[a-z0-9][a-z0-9._-]{0,79}$/;
export const REQ_ID_RE = /^desk-[a-z0-9][a-z0-9-]{7,63}$/;
export const NOTE_ID_RE = /^[0-9]{6,12}-[A-Za-z0-9]{3,16}$/;
