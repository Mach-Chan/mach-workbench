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
  <a href="#connect-claude-code"><b>Connect Claude Code</b></a> ·
  <a href="#connect-codex"><b>Connect Codex</b></a> ·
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

## Connect Claude Code

**What you need**

- macOS with `git`, `python3` and Node.js 22 or newer
- the [GitHub CLI](https://cli.github.com/), signed in with `gh auth login`
- [Claude Code](https://code.claude.com/docs/en/setup), installed and signed in

**Step 1: download and connect.** Run these in one folder, in this order:

```sh
git clone https://github.com/kunchenguid/firstmate
git clone https://github.com/Mach-Chan/mach-workbench
cd mach-workbench
node connect.mjs ../firstmate
```

It prints one line for each thing it sets up and ends with the next steps. If you already have Firstmate, skip the first line and replace `../firstmate` with its location.

**Step 2: start the main session.** Open a second terminal window in the folder from step 1:

```sh
cd firstmate
claude
```

On the first start, Claude Code asks whether you trust this folder. Choose “Yes, I trust this folder”. Then send a first message, for example “Start the watch and keep waiting for page submissions”. Claude Code reads its rules, checks its tools and begins to wait. If a tool is missing, it names the tool and installs it only after you agree.

**Step 3: start the page.** Back in the first window:

```sh
node server.mjs
```

Open <http://127.0.0.1:18924>.

**Step 4: check the connection.** In a third window, inside `mach-workbench`:

```sh
node connect.mjs --check
```

Three `✓` marks mean that you are connected. Now click “新建任务” (New task) and enter something harmless, such as “Please reply with one sentence: connected”. Under “提交记录” (Submissions) the task goes from “已送达” (Delivered) to “已接单” (Accepted), with the reply next to it.

<details>
<summary><b>If it does not connect</b></summary>

| What you see | What to do |
| --- | --- |
| `✗ 规则` (rules) | Run `node connect.mjs ../firstmate` again, then restart Claude Code |
| `✗ 收件监听` (inbox watch) | The same. Without it, an idle session may miss what you submit |
| `✗ 主会话` (main session), “未启动” (not started) | Make sure that Claude Code was started inside the Firstmate folder |
| `✗ 主会话`, “尚未进入等待” (not waiting yet) | Send the first message if you have not. Otherwise Claude Code is still busy or is asking for permission: look at its window |
| A submission gets no reply | See whether Claude Code is waiting for a confirmation. If not, send it “Please handle the inbox” |

</details>

## Connect Codex

**What you need**

- macOS with `git`, `python3`, `jq` and Node.js 22 or newer
- the [GitHub CLI](https://cli.github.com/), signed in with `gh auth login`
- the [Codex CLI](https://learn.chatgpt.com/docs/codex/cli), signed in with `codex login`

**Step 1: download and connect.** Run these in one folder, in this order:

```sh
git clone https://github.com/kunchenguid/firstmate
git clone https://github.com/Mach-Chan/mach-workbench
cd mach-workbench
node connect.mjs ../firstmate
```

It prints one line for each thing it sets up and ends with the next steps. If you already have Firstmate, skip the first line and replace `../firstmate` with its location.

**Step 2: start the main session.** Open a second terminal window in the folder from step 1:

```sh
cd firstmate
codex
```

If Codex offers an update first, you can skip it. On the first start it asks whether you trust this folder. Choose “Trust and continue”. It then says “Hooks need review”: these hooks are Firstmate's own, from `.codex/hooks.json`. Review them before you trust them. Mach also works with “Continue without trusting”. Then send a first message, for example “Start the watch and keep waiting for page submissions”.

**Step 3: start the page.** Back in the first window:

```sh
node server.mjs
```

Open <http://127.0.0.1:18924>.

**Step 4: check the connection.** In a third window, inside `mach-workbench`:

```sh
node connect.mjs --check
```

Three `✓` marks mean that you are connected. This can take a few minutes after the first message. Now click “新建任务” (New task) and enter something harmless, such as “Please reply with one sentence: connected”. Under “提交记录” (Submissions) the task goes from “已送达” (Delivered) to “已接单” (Accepted), with the reply next to it.

> [!NOTE]
> Codex waits in the foreground. Its window keeps showing “Working” and a running command, which starts again about every three minutes. That is normal; do not interrupt it. If it ends its turn instead, nothing you submit is picked up until you send it another message.

<details>
<summary><b>Let Codex wait quietly between turns</b></summary>

Firstmate has a second way of waiting that uses no model while nothing happens. It needs a release of the Codex CLI at 0.163.0 or newer, and you have to trust the hooks mentioned above. Before you start Codex, create an empty file in the Firstmate folder:

```sh
touch config/codex-stop-park
```

Delete the file to return to the default. If quiet waiting cannot start, Codex falls back to the foreground and notes the reason in `state/.codex-park.json`. The full conditions are in [Firstmate's documentation](https://github.com/kunchenguid/firstmate/blob/main/docs/configuration.md#codex-native-stop-park-configcodex-stop-park). We have not tried this mode together with Mach.

</details>

<details>
<summary><b>If it does not connect</b></summary>

| What you see | What to do |
| --- | --- |
| `✗ 规则` (rules) | Run `node connect.mjs ../firstmate` again, then restart Codex |
| `✗ 收件监听` (inbox watch) | The same. Without it, an idle session may miss what you submit |
| `✗ 主会话` (main session), “未启动” (not started) | Make sure that Codex was started inside the Firstmate folder and that you have sent the first message |
| `✗ 主会话`, “尚未进入等待” (not waiting yet) | Look at its window. Codex may still be busy or asking for permission. If it has stopped, send it “Keep waiting for page submissions” |
| A submission gets no reply | See whether Codex is still waiting in the foreground. If it has stopped, send it “Keep waiting for page submissions” |
| Codex says that GitHub is not signed in | This does not affect submissions and replies. Run `gh auth status` in a normal terminal to check |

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

Departments can be renamed on the page. [config/org.json](config/org.json) decides which department a task is sorted into. The interface of the server is described in [docs/API.md](docs/API.md) (Chinese). Run the tests with `npm test`.

</details>

## Limits

- Used and tested on macOS only.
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

Run `node connect.mjs --undo` in `mach-workbench`, then restart the main session. Tasks and reports stay as they are.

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
