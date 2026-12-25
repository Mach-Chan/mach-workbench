// One vocabulary for every page. Each word answers "whose turn is it?", and each has one plain
// sentence that says what is behind it. Where the record leaves something open, the sentence says so.
(() => {
  "use strict";
  const ASK = { approve: "待审批", supply: "待补充", decide: "待决定" };
  const SHORT = { approve: "待审批", supply: "待补充", decide: "待决定" };
  // Where a task stands.
  const STATE = {
    ask: ["待答复", "任务提出了一个问题，答复后才能继续。"],
    answered: ["已答复", "答复已送达，尚无确认收到的记录。"],
    unannounced: ["答复未送达", "答复已保存，但尚未通知对方。打开详情可重新通知。"],
    queued: ["未开始", "已列入清单，尚未开始执行。"],
    handed: ["已派工", "任务已派出，尚无进度记录。"],
    settled: ["待继续执行", "所等待的事项已有答复，尚无继续执行的记录。"],
    run: ["执行中", "两小时内有新的进度。"],
    paused: ["已暂停", "执行端已记录暂停，原因见进度。"],
    confirm: ["待确认", "正在等待一项确认，记录未注明具体事项。"],
    registered: ["曾登记待定", "曾登记一项待定事项，记录未注明是否仍在等待。"],
    stale: ["久未更新", "超过两小时没有新进度，无法确认是否仍在执行。"],
    unread: ["进度未知", "本次未读取到进度，或进度未注明时间，无法确认是否仍在执行。"],
    blocked: ["受阻", "执行端报告受阻，Firstmate 正在处理。"],
    failed: ["执行失败", "执行端报告执行失败。"],
    delivered: ["待归档", "成果已交付，等待 Firstmate 归档。"],
    done: ["已完成", "已结束并归档。"],
    // What came of the answer a task was waiting for, as Firstmate recorded it.
    handling: ["处理中", "Firstmate 已收到答复，正在处理。"],
    finished: ["已完成", "答复已处理完成，等待 Firstmate 归档。"],
    closed: ["无须操作", "答复已处理，无须进一步操作。"],
    undone: ["未完成", "答复未能处理完成，原因见处理结果。"],
  };
  const RESULT = { doing: "handling", done: "finished", none: "closed", failed: "undone" };
  // What a settled task last wrote is over. It is told as something of the past.
  const BEFORE = { "needs-decision": "当时的问题：", blocked: "当时的阻碍：" };
  // The columns and filters that gather those states.
  const STAGE = {
    me: ["待我处理", "待答复，以及已答复待记录的事项"],
    queued: ["未开始", "已列入清单但尚未开始，或已派工但尚无进度记录"],
    running: ["执行中", "执行端报告正在执行。久未更新、进度未知或答复处理中的任务也归入此列，卡片上会注明"],
    waiting: ["等待中", "已暂停、待确认、待继续执行，或曾登记待定"],
    blocked: ["受阻", "受阻、执行失败，或答复未能处理完成"],
    delivered: ["待归档", "成果已交付或答复已处理，尚未归档"],
    done: ["已完成", "最近完成，最多 30 件"],
  };
  // What became of something you sent.
  const SENT = {
    queued: ["已送达", "已放入 Firstmate 收件箱，尚未读取。"],
    read: ["已读，未回复", "Firstmate 已读，尚未回复。"],
    replied: ["已回复", "Firstmate 已回复。"],
    recorded: ["已记录", "内容已写入记录。"],
    accepted: ["已接单", "已转为任务。"],
    "accepted-unverified": ["接单待核实", "Firstmate 已回复接单，但任务清单中未找到对应任务。"],
    refused: ["未接受", "Firstmate 未接受，原因见回复。"],
    "reply-mismatch": ["回复不匹配", "回复内容与本次提交不符，需再次确认。"],
    unannounced: ["已保存，未通知", "内容已保存，但尚未通知 Firstmate。打开详情可重新通知。"],
    doing: ["处理中", "Firstmate 已收到，正在处理。"],
    resumed: ["已继续执行", "任务在答复之后已有新的进度。"],
    done: ["已完成", "已处理完成。"],
    none: ["无须操作", "Firstmate 确认无须操作。"],
    failed: ["未完成", "未能处理完成，原因见处理结果。"],
    withdrawn: ["已撤回", "任务已撤回，不再派工。"],
    removed: ["已移出", "已移出任务清单，提交记录保留。"],
  };
  const word = (state, action) => state === "ask" ? ASK[action] || STATE.ask[0] : STATE[state]?.[0] || "无法确认";
  const why = state => STATE[state]?.[1] || "";
  const before = (state, lane) => ["settled", ...Object.values(RESULT)].includes(state) ? BEFORE[lane] || "" : "";
  const short = action => SHORT[action] || "待答复";
  // How far something you sent has come, step by step. Only the record moves it on. The last step says
  // what came of it.
  const STEPS = ["已送达", "处理中", "处理结果"];
  const STEP_WHY = {
    sent: "已放入 Firstmate 收件箱，尚未读取。", queued: "已放入 Firstmate 收件箱，尚未读取。",
    doing: "Firstmate 已收到，正在处理。", accepted: "Firstmate 已接单，尚未开始执行。",
    replied: "Firstmate 已回复，尚未登记处理结果。", recorded: "已写入记录，处理结果未登记。",
    resumed: "任务已有新的进度。", done: "已处理完成。", none: "Firstmate 确认无须操作。", failed: "未能处理完成。",
  };
  const step = state => ({ sent: 0, queued: 0, doing: 1, accepted: 1, replied: 1, recorded: 1, resumed: 2, done: 2, none: 2, failed: 2 })[state] ?? -1;
  const steps = state => step(state) === 2 ? [STEPS[0], STEPS[1], SENT[state][0]] : STEPS;
  // The same in one short phrase, for a card or a balloon.
  const landed = state => ({ unannounced: "答复未送达", sent: "答复已送达", queued: "答复已送达", read: "答复处理中", doing: "答复处理中", replied: "答复已回复", recorded: "答复已记录" })[state]
    || (step(state) === 2 ? SENT[state][0] : "答复已提交");
  // Some labels come ready-made from the service: how far a task is, and what became of a message. They are
  // said in the words of this list. Anything that is not listed stays as it is.
  const SERVED = {
    "等你定": ASK.decide,
    "等你定（已登记为待定事项）": ASK.decide + "（已登记）",
    "等你答复": STATE.ask[0],
    "待你定的问题": "待决定的问题",
    "已答复，等工人继续": "已答复，" + STATE.settled[0],
    "已派工，等工人首条进度": STATE.handed[0] + "，尚无进度记录",
    "已交付，待收尾": STATE.delivered[0],
    "工人": "执行端",
    "Firstmate 已记录这条消息": "Firstmate 已记录该消息",
    "已保存，但还没有唤醒 Firstmate": "已保存，但尚未通知 Firstmate",
    "已送达 Firstmate 收件箱并已唤醒": "已送达 Firstmate 收件箱并已通知",
    "这次提交之前已送达（未重复投递）": "此前已送达，本次未重复投递",
    "这次提交之前已保存，但还没有唤醒 Firstmate，请点“重新唤醒”": "此前已保存，但尚未通知 Firstmate，请点击“重新通知”",
    "已保存到 Firstmate 收件箱，但唤醒没有发出，请点“重新唤醒”": "已保存到 Firstmate 收件箱，但通知未发出，请点击“重新通知”",
    "唤醒仍未成功，请稍后再试": "通知仍未发出，请稍后重试",
  };
  // A question on record starts with such a label too. One in the marked form speaks for itself.
  const served = text => Object.hasOwn(SERVED, text) ? SERVED[text] : String(text ?? "")
    .replace(/^待你定：(?=\s*【)/, "").replace(/^待你定：/, ASK.decide + "：")
    .replace(/^回复接单 (\S+)，但待办里还查不到$/, "回复接单 $1，任务清单中未找到")
    .replace(/^Firstmate 的回复写的是 (\S+)，与投递的 (\S+) 不符/, "Firstmate 的回复对应 $1，与提交的 $2 不符");
  window.MachWords = Object.freeze({ word, why, before, short, step, steps, landed, served, RESULT, STEPS, STEP_WHY, STATE, STAGE, SENT, ASK });
})();
