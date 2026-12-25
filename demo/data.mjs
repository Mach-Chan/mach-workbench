// Invented sample: a small town library with a handful of ordinary tasks. Nothing here is real.
// Times are minutes before the start of the demo.
const Q = (title, options, advice, background) =>
  [`【问题】${title}`, ...options.map(([label, then], i) => `【选项${"ABCD"[i]}】${label}：${then}`), `【建议】${advice}`, ...(background ? [`【背景】${background}`] : [])];

export const tasks = [
  { id: "page-booking", title: "座位预约页面改版原型", engine: "claude", since: 1, intent: "把座位预约页面改简单一些：先选时间，再选座位，两步完成。手机上也要好用。",
    status: [[96, "working: 已看完现有页面，列出三处多余步骤"], [58, "working: 两步预约的流程已画完，正在做手机版"], [9, "working: 手机版已完成，正在处理座位已满时的提示"]],
    next: ["working: 座位已满时改为推荐相邻时段，正在写提示文字", "working: 提示文字已写完，正在检查键盘操作", "working: 键盘操作检查完毕，正在整理交付说明"] },
  { id: "review-booking", title: "座位预约页面独立复核", engine: "codex", since: 0, origin: "page-booking", intent: "独立复核座位预约页面的原型，重点看流程是否完整、文字是否清楚。",
    status: [[41, "working: 已读完流程说明，正在逐页核对"], [12, "working: 桌面版核对完毕，发现一处按钮文字不一致，正在看手机版"]],
    next: ["working: 手机版核对完毕，正在整理复核意见", "working: 复核意见已写好，正在补充截图编号"],
    files: { "copy-check.md": "# 按钮文字核对\n\n第二步的按钮写作“提交”，第一步写作“下一步”，建议统一为“下一步”和“完成预约”。\n" } },
  { id: "report-loans", title: "十二月借阅统计报表", engine: "codex", since: 1, intent: "做一份十二月的借阅统计，给周五的例会使用，一页就够。",
    status: [[74, "working: 已汇总十二月的借阅记录，共三张表"], [6, `needs-decision [key=scope]: ${Q("借阅统计是否包含电子书？", [["包含电子书", "总量更完整，与上月口径不同，需要加一行说明"], ["只统计纸质书", "可以直接与上月对比，电子书另列一行"]], "B，例会主要看与上月的变化", "两种口径的数字都已算好").join("")}`]] },
  { id: "dashboard-visits", title: "到馆人数看板", engine: "claude", since: 2, intent: "每天的到馆人数做成看板，能看出哪几个时段最忙。",
    status: [[180, "working: 数据已接好，正在做按小时的分布图"], [22, "working: 分布图已完成，正在标出最忙的三个时段"]],
    next: ["working: 最忙时段已标出，正在核对周末数据", "working: 周末数据核对完毕，正在调整图例"] },
  { id: "backup-nightly", title: "每晚备份检查", engine: "claude", since: 3, intent: "确认每晚的备份都能还原，不只是看文件在不在。",
    status: [[240, "working: 已完成一次还原演练，内容完整"], [65, "paused [wait=job]: 等待今晚的备份完成后再核对一次"]] },
  { id: "prd-renewal", title: "图书续借需求整理", engine: "claude", since: 1, intent: "把续借的规则写清楚：能续几次，有人预约时怎么办。",
    status: [[88, "working: 已整理现有规则与常见问题"], [17, `needs-decision [key=limit]: ${Q("有人预约时是否还能续借？", [["不能续借", "预约的读者等待时间最短，借阅者需要按时归还"], ["可以续借一次", "只延长七天，预约的读者会晚一周拿到"], ["由馆员决定", "页面显示“请联系馆员”，不自动处理"]], "A，规则最简单，也最容易解释").join("")}`]] },
  { id: "home-reading", title: "读书会行程安排", engine: "claude", since: 2, intent: "安排一月的读书会，两次，周六下午。",
    status: [[130, "working: 已列出可用的三个周六"], [34, "done: 两次读书会的日期、地点和书目已排好，见交付文件"]],
    report: "# 一月读书会安排\n\n## 结论\n两次读书会定在第二个和第四个周六下午两点，地点为二楼活动室，每次约九十分钟。\n\n| 场次 | 主题 | 准备 |\n| --- | --- | --- |\n| 第一次 | 短篇小说 | 每人选一篇 |\n| 第二次 | 自然随笔 | 带一张照片 |\n",
    files: { "checklist.md": "# 会前清单\n\n- 投影仪\n- 签到表\n- 热水与纸杯\n" } },
  { id: "ui-signage", title: "楼层导览界面文字", engine: "codex", since: 0, intent: "一楼入口的导览屏文字太多，精简到一眼能看完。",
    status: [[28, "working: 已把十四行文字减到六行，正在试两种字号"]],
    next: ["working: 选定较大的字号，正在核对楼层名称", "working: 楼层名称核对完毕，正在导出文字稿"] },
  { id: "opening-hours", title: "元旦假期开放时间", queued: true, since: 0, hold: 50,
    question: Q("元旦当天是否开放？", [["全天闭馆", "一月二日恢复正常，公告今天可以发出"], ["上午开放", "九点至十二点开放，需要两位同事值班"], ["正常开放", "需要重新安排当天的值班表"]], "B，往年元旦上午到馆人数较多", "公告需要提前三天发布，三种版本都已写好。").join("\n") },
  { id: "ui-night", title: "检索界面夜间配色", queued: true, since: 1 },
  { id: "prd-search", title: "检索框需求整理", engine: "claude", done: 1, since: 4, intent: "检索框支持按作者和主题查找。",
    report: "# 检索框需求整理\n\n## 结论\n检索框支持书名、作者、主题三种查找方式，默认按相关程度排序。\n\n1. 输入两个字后开始提示。\n2. 没有结果时给出相近的书目。\n" },
  { id: "review-search", title: "检索框独立验收", engine: "codex", done: 0, since: 1, origin: "prd-search", intent: "对照需求逐条验收检索框。",
    report: "# 检索框独立验收\n\n## 结论\n十二条需求全部通过。没有结果时的提示文字已按意见修改。\n" },
  { id: "data-catalog", title: "书目数据清理", engine: "codex", done: 2, since: 6, intent: "清理重复的书目。",
    report: "# 书目数据清理\n\n## 结论\n重复书目已合并，原始记录另存一份，可以随时恢复。\n" },
  { id: "home-notes", title: "读书笔记整理", engine: "claude", done: 3, since: 5, intent: "把零散的读书笔记按书名归类。",
    report: "# 读书笔记整理\n\n## 结论\n笔记已按书名归为九组，每组附一段摘要。\n" },
];

// What is said in the sessions of the two tasks that have a conversation to read
export const talks = {
  "page-booking": [
    [96, "assistant", "已看完现有的预约页面。目前需要五步，其中三步可以合并：\n\n1. 选择楼层和选择区域可以放在同一张图上。\n2. 确认信息页没有新的内容，可以去掉。\n3. 登录可以推迟到最后一步。\n\n我先画出两步的流程，再做手机版。"],
    [58, "assistant", "两步流程已画完：\n\n- **第一步**：选择日期与时段，已满的时段显示为灰色。\n- **第二步**：在平面图上选择座位，点选后直接完成预约。\n\n手机上平面图改为按区域列出的清单，避免放大和拖动。"],
    [31, "user", "手机版的清单请把靠窗的座位放在前面。"],
    [30, "assistant", "已调整。清单现在按“靠窗、安静区、普通区”的顺序排列，每一项都标出是否有插座。"],
    [9, "assistant", "手机版已完成。正在处理座位已满时的提示：初步想法是推荐相邻的两个时段，点选后直接跳转。"],
  ],
  "report-loans": [
    [74, "assistant", "十二月的借阅记录已汇总为三张表：按类别、按年龄段、按星期。周三和周六的借阅量最高。"],
    [6, "assistant", "有一处需要确认：电子书是否计入总量。两种口径的数字都已算好，确认后即可完成报表。"],
  ],
};

// Submitted from the page earlier today, and what came of it
export const sent = [
  { min: 120, title: "楼层导览界面文字", detail: "一楼入口的导览屏文字太多，精简到一眼能看完。", engine: "Codex", reply: [119, "接单 task=ui-signage"], result: [27, "doing", "已减到六行，正在试两种字号"] },
  { min: 150, task: "dashboard-visits", words: "请把去年同期的到馆人数也放进看板。", reply: [149, "已记录 task=dashboard-visits"], result: [140, "failed", "没有找到去年的到馆记录，请提供文件后再试"] },
  { min: 16, title: "整理旧海报的扫描件", detail: "把去年的活动海报按月份归类。", engine: "Claude Code" }, // nobody has taken this one: it can be withdrawn
  { min: 68, task: "backup-nightly", words: "还原演练请安排在闭馆之后。", reply: [67, "已记录 task=backup-nightly"], result: [65, "done", "已改为闭馆后进行，今晚首次执行"] },
];

export const flows = [
  { fromTask: "review-booking", toTask: "page-booking", fromDept: "quality", toDept: "product", kind: "received", what: "按钮文字的核对意见", says: "第二步的按钮文字需要与第一步统一",
    file: "copy-check.md", made: 26, via: "Firstmate", got: 21, reply: "已统一为“下一步”和“完成预约”", evidence: "复核任务交付 copy-check.md，由 Firstmate 转达；原型任务回复已修改。" },
  { fromTask: "review-search", toTask: "prd-search", fromDept: "quality", toDept: "product", kind: "review", what: "检索框的逐条验收", says: "十二条需求全部通过",
    file: "report.md", made: 300, evidence: "验收任务交付 report.md，对照检索框需求逐条核对。" },
];
