# 接口说明

服务只监听 `127.0.0.1`，默认端口 `18924`。接口供自带的网页使用，以后可能变动。

## 通用约定

- `Host` 只能是 `127.0.0.1:<端口>` 或 `localhost:<端口>`，否则返回 421。
- 内容为 UTF-8 JSON。时间为 ISO 8601 字符串，`lane.at` 为以秒计的时间戳。
- 数量为 `null` 表示暂时无法确认，不等于 0。`degraded` 列出未能读取的来源。
- 文本已去除控制字符，并隐去常见格式的口令与密钥。
- 任务编号的格式为 `[a-z0-9][a-z0-9._-]{0,79}`。

## 读取（GET）

| 路径 | 内容 |
| --- | --- |
| `/api/session` | `{ csrf, ui }`，同时写入 `desk_csrf` cookie。提交之前先调用一次 |
| `/api/snapshot[?fresh=1]` | 页面所需的全部数据，见下 |
| `/api/alerts` | 需要提醒的事项：`{ generatedAt, complete, degraded, count, knownCount, items, … }` |
| `/api/org` | 部门：`{ version, departments: [{ id, name, parentId, engine, archived }] }` |
| `/api/context?task=<编号>` | 一项任务的原始需求、动态、交付文件与报告摘要 |
| `/api/report?task=<编号>` | 任务报告：`{ task, path, text }` |
| `/api/artifact?task=<编号>&file=<相对路径>` | `context` 中列出的一个交付文件 |
| `/api/conversation?task=<编号>[&before=<分页>]` | 执行端的会话内容 |

`/api/snapshot` 的主要字段：

| 字段 | 含义 |
| --- | --- |
| `sources`、`degraded` | 各来源是否读取成功 |
| `firstmate` | `{ canReceive, consumer, lock }`，主会话能否接收 |
| `mine` | 等待答复的事项 |
| `answered` | 已从网页答复，等待 Firstmate 记录 |
| `history` | 48 小时之前提出、尚未答复的事项 |
| `stale`、`deferred` | 可能已失效的事项、暂缓的事项 |
| `progress`、`done` | 进行中、最近完成 |
| `submissions` | 网页提交及其状态、回复、处理结果 |

任务的 `outcome` 与提交的 `result` 来自处理结果文件，状态为 `doing`、`done`、`none` 或 `failed`。

## 提交（POST）

请求需要 `Content-Type: application/json`、`X-Desk-CSRF: <csrf>`、同源的 `Origin` 与 cookie。每分钟最多 20 次，正文不超过 32 KB。

| 路径 | 请求 | 作用 |
| --- | --- | --- |
| `/api/tasks` | `{ requestId, title, detail, engine?, department? }` | 新建任务 |
| `/api/answers` | `{ requestId, task, text, decisionKey? }` | 答复问题 |
| `/api/messages` | `{ requestId, task, text }` | 对任务的后续说明 |
| `/api/reconcile` | `{ requestId, task }` | 请 Firstmate 核实事项是否已失效 |
| `/api/marks` | `{ requestId, submission, action }` | `withdraw` 撤回、`remove` 移出清单、`restore` 恢复 |
| `/api/remind` | `{ requestId, noteId }` | 等待过久时重新通知 |
| `/api/announce` | `{ noteId }` | 已保存但未通知时，再次通知 |
| `/api/org` | `{ version, departments }` | 保存部门设置 |

`requestId` 为 `desk-` 加小写 UUID。重试时使用同一个 `requestId`，不会重复提交；内容不同时返回 409。

除 `/api/marks` 与 `/api/org` 写入 `var/` 外，提交内容都通过 Firstmate 的 `bin/fm-inbox.sh` 放入收件箱。撤回与恢复会同时通知 Firstmate。

## 配置文件

| 文件 | 内容 |
| --- | --- |
| `config/local.json` | Firstmate 文件夹与端口，由 `connect.mjs` 写入，不进入版本库 |
| `config/org.json` | 自动归类到部门的依据、任务之间的关系、不显示的任务 |
| `config/verify-rules.json` | 判断事项是否已失效的依据 |
| `config/feedback.json` | 处理结果文件的位置，以及多少分钟未读取时提示 |
