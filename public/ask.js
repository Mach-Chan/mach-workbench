// How a question may be written so that it can be answered with one click.
//
//   【问题】分享海报默认带二维码吗？
//   【选项A】默认带：分享出去能直接扫码，海报会挤一点
//   【选项B】默认不带：海报干净，要的人自己打开
//   【建议】A，上周 7 成分享来自扫码
//   【背景】现在两种都做好了，只差定一个默认值
//   【资料】data/poster-0102/report.md
//
// One line or several, both work. Only these written marks count. A question without them stays the plain
// text it is: options are never worked out from ordinary sentences, because a wrong guess would have the
// person answer something nobody asked.
(() => {
  "use strict";
  // Every mark that starts with “选项” is one, also a fifth or a numbered one. Otherwise its text would
  // run on in the option before it, and be sent as part of that.
  const MARK = /【\s*(问题|选项\s*([^】]{0,12}?)|建议|背景|资料)\s*】/g;
  const tidy = s => String(s || "").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
  const oneLine = s => tidy(s).replace(/\s*\n\s*/g, " ");

  function parse(input) {
    const text = String(input || "").replace(/\r\n?/g, "\n");
    const marks = [...text.matchAll(MARK)];
    if (!marks.length) return null;
    const parts = marks.map((m, i) => ({
      kind: m[2] === undefined ? m[1] : "选项", id: (m[2] || "").toUpperCase(),
      text: tidy(text.slice(m.index + m[0].length, marks[i + 1] ? marks[i + 1].index : undefined)),
    }));
    const only = kind => { const all = parts.filter(p => p.kind === kind); return all.length === 1 ? all[0].text : ""; };
    // One record holds one question. Two of them, or none, is not this format.
    const title = oneLine(only("问题"));
    if (!title) return null;
    // Text cut off on the way here ends in an ellipsis. The last part may then miss its end, so nothing
    // is offered until the full text has been read.
    const cut = /(?:…|\.\.\.)\s*$/.test(text);
    const options = parts.filter(p => p.kind === "选项").map(p => {
      const line = oneLine(p.text), at = line.search(/[：:]/);
      return { id: p.id, label: (at < 0 ? line : line.slice(0, at)).trim(), note: at < 0 ? "" : line.slice(at + 1).trim() };
    });
    const inOrder = options.every((o, i) => o.id === "ABCD"[i] && o.label);
    const offered = !cut && options.length >= 2 && inOrder ? options : [];
    const said = oneLine(only("建议")), m = /^(?:选\s*)?([A-Da-d])(?![A-Za-z])\s*[，,。：:、；;]?\s*/.exec(said);
    const advised = m && offered.some(o => o.id === m[1].toUpperCase()) ? m[1].toUpperCase() : "";
    // The label a log puts in front of a line, such as “待定：”, is no background.
    const intro = tidy(text.slice(0, marks[0].index)).replace(/^(?:待定|待审批|需决定|需补充|受阻)(?:（[^）]*）)?\s*[:：]?$/, "");
    return {
      title, cut, options: offered,
      // Marked options that cannot be offered are still shown as written, never dropped in silence.
      loose: offered.length ? [] : options,
      advice: said ? { id: advised, text: advised ? said.slice(m[0].length).trim() : said } : null,
      background: [intro, tidy(only("背景"))].filter(Boolean).join("\n"),
      sources: tidy(only("资料")),
    };
  }

  // The same question as ordinary lines, for places that only show a record. Any other text stays as it is.
  function plain(text) {
    const a = parse(text);
    if (!a) return String(text || "");
    return [a.title, ...(a.options.length ? a.options : a.loose).map(o => (o.id + " " + o.label).trim() + (o.note ? "：" + o.note : "")),
      a.advice ? "建议 " + [a.advice.id, a.advice.text].filter(Boolean).join("，") : "",
      a.background, a.sources ? "资料 " + a.sources : ""].filter(Boolean).join("\n");
  }

  // What is sent is a sentence anybody can read without this page.
  const answer = (option, note) => ["选 " + option.id + "：" + option.label, note && note.trim() ? "补充：" + note.trim() : ""].filter(Boolean).join("\n");
  // Which option a sent answer chose. Only the exact sentence above counts.
  function chosen(text) {
    const m = /^选 ([A-D])：([^\n]+)/.exec(String(text || "").trim());
    return m ? { id: m[1], label: m[2].trim() } : null;
  }
  window.MachAsk = Object.freeze({ parse, plain, answer, chosen });
})();
