<p align="center"><b>English</b> | <a href="README.zh-CN.md">简体中文</a></p>

<p align="center">
  <img src="docs/images/header.svg" width="100%" alt="Mach: your AI crew at work in a pixel office">
</p>

<p align="center">
  <img src="docs/images/badge-local.svg" height="24" alt="Data: local only">
  <img src="docs/images/badge-node.svg" height="24" alt="Node.js 22 or newer">
  <img src="docs/images/badge-deps.svg" height="24" alt="No dependencies">
  <img src="docs/images/badge-claude.svg" height="24" alt="Works with Claude Code">
  <img src="docs/images/badge-codex.svg" height="24" alt="Works with Codex">
  <img src="docs/images/badge-macos.svg" height="24" alt="Tested on macOS">
</p>

<p align="center">
  <a href="#try-it-with-one-command"><b>Try it</b></a> ·
  <a href="#get-started"><b>Get started</b></a> ·
  <a href="#what-the-app-adds-to-the-page"><b>Mac app</b></a> ·
  <a href="#the-views"><b>The views</b></a> ·
  <a href="#questions-and-answers"><b>Q&amp;A</b></a>
</p>

**Mach is a local web desk for [Firstmate](https://github.com/kunchenguid/firstmate).** Firstmate lets one Claude Code or Codex session run a whole crew of agents. Mach puts that crew on one page: who is working on what, which question is waiting for you, and what has been delivered. You hand out tasks, answer questions and read results without going back to the terminal.

<p align="center">
  <img src="docs/images/office.gif" width="860" alt="The pixel office: people type and walk about, one asks a question, and a letter with the answer flies in">
</p>

<p align="center"><sub>Everybody in the office stands for a task. Those at work are typing. Those with a question turn round and ask. Your answer flies in as a letter. This recording shows the sample data below.</sub></p>

## Try it with one command

No Firstmate, no model and no account needed. All it takes is [Node.js](https://nodejs.org/) 22 or newer:

```sh
git clone https://github.com/Mach-Chan/mach-workbench
cd mach-workbench
node demo.mjs
```

Open <http://127.0.0.1:18925>. You are now running an invented small-town library, and a short script plays the part of Firstmate. Create a task, pick an answer, look around. Press `Ctrl+C` to stop; the sample data is deleted.

> [!NOTE]
> The interface is in Simplified Chinese only. This page gives the meaning of each button in brackets.

## How it works

<p align="center">
  <img src="docs/images/flow.svg" width="100%" alt="The page sends a task to Firstmate, Claude Code or Codex does the work, and the reply returns to the page">
</p>

Mach never calls a model. It reads the records in your Firstmate folder, shows them, and puts what you submit into Firstmate's inbox. Accepting, assigning and replying is done by Firstmate's main session, which can be Claude Code or Codex.

> [!IMPORTANT]
> Keep the main session running. While it is closed you can still read and submit; submissions wait in line until it starts again.

## Get started

You need macOS 14 or newer. Download and build the app (this takes Apple's command line tools: `xcode-select --install`):

```sh
git clone https://github.com/Mach-Chan/mach-workbench
cd mach-workbench
mac/build.sh
```

Open the `mac/Mach.app` it makes. Leave the `mach-workbench` folder where it is, because the app starts the service from there; the app itself may go into Applications. On the first start, “设置引导” (Setup guide) opens and takes you through these steps:

1. **“所需软件” (Software):** looks for Node.js, Git, Python 3, the GitHub CLI, and Claude Code or Codex, and gives you the command for whatever is missing.
2. **“Firstmate 文件夹” (Firstmate folder):** choose the one you have, or download it.
3. **“连接” (Connect):** lists the files it will write, and writes them only after you click “连接”.
4. **“主会话” (Main session):** starts Claude Code or Codex in Terminal and gives you the first message to send.
5. **“通知” (Notifications) and “试一次” (Try it):** decide about notifications, then submit one task and get your first answer.

No Firstmate or no account yet? Choose “先看示例” (See a sample) on the first page. All of its data is invented.

You can close the guide at any time and go on later from “帮助 → 设置引导” (Help → Setup guide). Disconnecting is part of its “连接” step.

> [!IMPORTANT]
> Keep the main session running. While it is closed you can still read and submit; submissions wait in line until it starts again.

> [!NOTE]
> Codex waits in the foreground. Its window keeps showing “Working” and a running command, which starts again about every three minutes. That is normal; do not interrupt it. If it ends its turn instead, nothing you submit is picked up until you send it another message.

### What the app adds to the page

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/app-dark.png">
  <img src="docs/images/app.png" alt="The window of the Mach app with the sample data">
</picture>

- A window and a Dock icon of its own, with the number of things waiting for you on the icon.
- One notification for a new question; a click opens it.
- It starts the service when it is not running.
- Motion: a new question moves into the list, your answer flies to “提交记录” (Submissions), views slide in. Turn it off under “显示 → 动效” (View → Motion); it also follows the system's Reduce Motion setting.

The page and the data are the same as in the browser, and you can use both at once.

**Removing the app:** quit Mach, then delete `Mach.app`, `~/Library/Application Support/Mach` and `~/Library/WebKit/com.firstmate.mach.app`. To stop the service as well, run `bin/ctl.sh stop`. If you want to disconnect Firstmate, do that first; see [Questions and answers](#questions-and-answers).

<details>
<summary><b>Without the app: connect with commands</b></summary>

You need `git`, `python3`, Node.js 22 or newer, the [GitHub CLI](https://cli.github.com/) signed in, and [Claude Code](https://code.claude.com/docs/en/setup) or the [Codex CLI](https://learn.chatgpt.com/docs/codex/cli) signed in. Codex also needs `jq`.

Run these in one folder, in this order. If you already have Firstmate, skip the first line and replace `../firstmate` with its location:

```sh
git clone https://github.com/kunchenguid/firstmate
git clone https://github.com/Mach-Chan/mach-workbench
cd mach-workbench
node connect.mjs ../firstmate
node server.mjs
```

Open a second terminal window, start the main session, and send it a first message, for example “Start the watch and keep waiting for page submissions”:

```sh
cd firstmate
claude    # or codex
```

On the first start it asks whether you trust this folder: choose yes. Codex then says “Hooks need review”: these hooks are Firstmate's own, from `.codex/hooks.json`. Review them before you trust them. Mach also works with “Continue without trusting”.

The page is at <http://127.0.0.1:18924>. Run `node connect.mjs --check` in `mach-workbench`: three `✓` marks mean that you are connected. With Codex this can take a few minutes. `node connect.mjs --undo` disconnects.

</details>

<details>
<summary><b>If it does not connect</b></summary>

In the app, the setup guide shows the step that is not finished. With commands, run `node connect.mjs --check`:

| What you see | What to do |
| --- | --- |
| `✗ 规则` (rules) | Run `node connect.mjs ../firstmate` again, then restart the main session |
| `✗ 收件监听` (inbox watch) | The same. Without it, an idle session may miss what you submit |
| `✗ 主会话` (main session), “未启动” (not started) | Make sure that it was started inside the Firstmate folder and that you have sent the first message |
| `✗ 主会话`, “尚未进入等待” (not waiting yet) | Look at its window. It may still be busy or asking for permission. If Codex has stopped, send it “Keep waiting for page submissions” |
| A submission gets no reply | See whether the main session is waiting for a confirmation. If not, send Claude Code “Please handle the inbox”, or Codex “Keep waiting for page submissions” |
| Codex says that GitHub is not signed in | This does not affect submissions and replies. Run `gh auth status` in a normal terminal to check |

</details>

<details>
<summary><b>Let Codex wait quietly between turns</b></summary>

Firstmate has a second way of waiting that uses no model while nothing happens. It needs a release of the Codex CLI at 0.163.0 or newer, and you have to trust Firstmate's hooks. Before you start Codex, create an empty file in the Firstmate folder:

```sh
touch config/codex-stop-park
```

Delete the file to return to the default. If quiet waiting cannot start, Codex falls back to the foreground and notes the reason in `state/.codex-park.json`. The full conditions are in [Firstmate's documentation](https://github.com/kunchenguid/firstmate/blob/main/docs/configuration.md#codex-native-stop-park-configcodex-stop-park). We have not tried this mode together with Mach.

</details>

## Choose who does the work

The main session accepts and assigns. The work itself can go to the other program: for example, Claude Code leads and Codex carries out the tasks.

| Where | What it does |
| --- | --- |
| “执行方式” (Run with) in the new-task window | For this one task: Claude Code, Codex, or automatic |
| The default of each department, under “组织” (Organisation) | Used when a task does not say |
| `config/crew-harness` in the Firstmate folder | One word, `claude` or `codex`. Without this file, tasks use the same program as the main session |

The program you choose has to be installed and signed in.

## The rules for Firstmate

Firstmate knows nothing about Mach. `connect.mjs` therefore adds a short set of rules to `data/captain.md` in the Firstmate folder, a file that both Claude Code and Codex read at every start. The rules say how to reply to each submission, how to list options so that the page can show them as buttons, and how to record what came of an answer.

Read them in [docs/firstmate-rules.md](docs/firstmate-rules.md) (Chinese). Your own text in `data/captain.md` stays as it is. `node connect.mjs --undo` takes the rules out again.

## The views

### “像素办公室” (Pixel office)

Everybody stands for a task and sits with their department. Click somebody to see how they are getting on. The sky outside follows the time on your computer.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-office-dark.png">
  <img src="docs/images/view-office.png" alt="The pixel office view">
</picture>

### “专注办公室” (Focus mode)

Only the office, the open questions and the tasks under way.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-focus-dark.png">
  <img src="docs/images/view-focus.png" alt="Focus mode">
</picture>

### “待我处理” (Waiting for me)

Questions come with options, a recommendation and the reason for it. Pick one, or write your own answer.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-answer-dark.png">
  <img src="docs/images/view-answer.png" alt="Answering a question with buttons">
</picture>

### “新建任务” (New task)

Give it a title and a description, then choose a department and a program.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-new-task-dark.png">
  <img src="docs/images/view-new-task.png" alt="The new-task window">
</picture>

### “完整对话” (Full conversation)

Read what the agent has written in its session, and add a message in the same place.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-conversation-dark.png">
  <img src="docs/images/view-conversation.png" alt="The full conversation of a task">
</picture>

### “提交记录” (Submissions)

Every answer shows what came of it: under way, done, or not done and why. A task nobody has taken can be withdrawn, and a long wait is pointed out.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-results-dark.png">
  <img src="docs/images/view-results.png" alt="Submissions and their results">
</picture>

<details>
<summary><b>More: overview, 2D workflow, finished tasks</b></summary>

**“工作总览” (Overview)**: tasks by department, as a summary, a board or a timeline.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-work-dark.png">
  <img src="docs/images/view-work.png" alt="The overview">
</picture>

**“2D 工作流” (2D workflow)**: how far each task has come.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-flow-dark.png">
  <img src="docs/images/view-flow.png" alt="The 2D workflow">
</picture>

**“已完成” (Finished)**: recent results and their reports.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-done-dark.png">
  <img src="docs/images/view-done.png" alt="Finished tasks">
</picture>

</details>

## What it reads and writes

> [!TIP]
> Mach listens on `127.0.0.1` only. The page contacts no outside address and uploads nothing. Claude Code and Codex still talk to their model services as they always do.

| What | Where | How |
| --- | --- | --- |
| Tasks, progress, reports, deliverables | `data/` and `state/` in the Firstmate folder | Read |
| Conversations | `~/.claude/projects` and `~/.codex/sessions` | Read; only sessions that belong to a registered task are shown |
| What you submit | Firstmate's inbox, `state/inbox/` | Written with Firstmate's own `bin/fm-inbox.sh` |
| Departments, withdrawn tasks, conversation index | `var/` in `mach-workbench` | Read and written |
| The app's settings, and text you have not sent yet (kept for a day) | `~/Library/Application Support/Mach/` | Read and written by the app |
| The connection | `config/local.json` here; in the Firstmate folder `data/captain.md`, `data/backlog.md`, `data/mach-results/` and `state/mach-inbox.check.*` | Written by `connect.mjs`; results are added by the main session |

The page hides passwords and keys in common formats, but it cannot recognise every form. Do not expose the page to a public network.

<details>
<summary><b>Settings</b></summary>

`connect.mjs` writes `config/local.json`. You can also write it yourself; see [config/local.example.json](config/local.example.json). Environment variables take precedence.

| Variable | Name in the file | Meaning |
| --- | --- | --- |
| `DESK_FM_HOME` | `firstmate` | The Firstmate folder |
| `DESK_PORT` | `port` | The port, `18924` by default |
| `DESK_VAR` | | Where departments, withdrawn tasks and the conversation index are kept |

Another port: `node connect.mjs ../firstmate --port 18930`.

In the background: `bin/ctl.sh start`, `bin/ctl.sh status`, `bin/ctl.sh stop`.

Departments can be renamed on the page. [config/org.json](config/org.json) decides which department a task is sorted into. The interface of the server is described in [docs/API.md](docs/API.md) (Chinese). Run the tests with `npm test`. The source of the app is in [mac/](mac/README.md).

</details>

## Limits

- Used and tested on macOS only. The app needs macOS 14 or newer.
- Made for one person on one computer. There are no accounts and no permissions.
- Replies depend on the main session. While it is waiting for a confirmation in its window, submissions wait too.
- Conversations are read from the local session files of Claude Code and Codex. If their format changes, conversations may not be shown for a while; everything else keeps working.
- The interface is in Simplified Chinese only.

## Questions and answers

<details>
<summary><b>It says “端口已被占用” (the port is in use)</b></summary>

Choose another one: `DESK_PORT=18930 node server.mjs`. For the sample: `node demo.mjs 18931`.

</details>

<details>
<summary><b>Can I just look, without Firstmate?</b></summary>

Yes, with `node demo.mjs`. Real tasks need Firstmate.

</details>

<details>
<summary><b>Can I use Claude Code and Codex together?</b></summary>

Yes. A Firstmate folder has one main session at a time, but its tasks can go to either program. See “Choose who does the work”.

</details>

<details>
<summary><b>How do I disconnect?</b></summary>

In the app, open “帮助 → 设置引导” (Help → Setup guide) and choose “取消连接” (Disconnect) in the “连接” step. Or run `node connect.mjs --undo` in `mach-workbench`. Then restart the main session. Tasks and reports stay as they are.

</details>

<details>
<summary><b>Does Mach cost anything extra?</b></summary>

Mach calls no model. The main session and the agents use your Claude Code or Codex account when they handle submissions and tasks.

</details>

## Thanks

- [Firstmate](https://github.com/kunchenguid/firstmate) accepts, assigns and records the work.
- [Pixel Agents](https://github.com/pixel-agents-hq/pixel-agents) is where the drawing engine of the office and the art of its people come from. Our changes are listed in [docs/pixel-agents-changes.md](docs/pixel-agents-changes.md).
- [MetroCity](https://jik-a-4.itch.io/metrocity-free-topdown-character-pack) by JIK-A-4 is the art that those people are based on.

## License

Mach’s own code is released under the [MIT License](LICENSE). The parts made by others keep their own licences, listed in [THIRD-PARTY.md](THIRD-PARTY.md).
