<p align="center"><a href="README.md">English</a> | <b>简体中文</b></p>

<p align="center">
  <img src="docs/images/header.svg" width="100%" alt="Mach：把 AI 团队的工作，放进一间像素办公室">
</p>

<p align="center">
  <img src="docs/images/badge-local.svg" height="24" alt="数据只在本机">
  <img src="docs/images/badge-node.svg" height="24" alt="Node.js 22 或更新版本">
  <img src="docs/images/badge-deps.svg" height="24" alt="无第三方依赖">
  <img src="docs/images/badge-claude.svg" height="24" alt="支持 Claude Code">
  <img src="docs/images/badge-codex.svg" height="24" alt="支持 Codex">
  <img src="docs/images/badge-macos.svg" height="24" alt="已在 macOS 上检查">
</p>

<p align="center">
  <a href="#一条命令看示例"><b>看示例</b></a> ·
  <a href="#接入-claude-code"><b>接入 Claude Code</b></a> ·
  <a href="#接入-codex"><b>接入 Codex</b></a> ·
  <a href="#各个页面"><b>各个页面</b></a> ·
  <a href="#常见问题"><b>常见问题</b></a>
</p>

**Mach 是 [Firstmate](https://github.com/kunchenguid/firstmate) 的本机网页工作台。** Firstmate 让一个 Claude Code 或 Codex 会话带领多个执行端同时工作，Mach 把这些工作放在一个网页里：谁在做什么，哪个问题在等待答复，交付了什么。提交任务、回答问题、查看结果，都不必回到终端。

<p align="center">
  <img src="docs/images/office.gif" width="860" alt="像素办公室：同事在打字、走动，有人提问，答复以信件飞入">
</p>

<p align="center"><sub>办公室里的每位同事对应一项任务。正在处理的在打字，有问题的会转过身来提问，答复以信件飞入。画面来自下方的示例数据。</sub></p>

## 一条命令看示例

不需要 Firstmate，不需要模型，也不需要账号。安装 [Node.js](https://nodejs.org/) 22 或更新版本即可：

```sh
git clone https://github.com/Mach-Chan/mach-workbench
cd mach-workbench
node demo.mjs
```

打开 <http://127.0.0.1:18925>。示例是一座虚构的小镇图书馆，Firstmate 的回复由脚本写入。可以新建任务、选择答案、切换页面。按 `Ctrl+C` 结束，示例数据随即删除。

## 工作方式

<p align="center">
  <img src="docs/images/flow.svg" width="100%" alt="网页提交到 Firstmate，由 Claude Code 或 Codex 执行，答复回到网页">
</p>

Mach 不调用任何模型。它读取 Firstmate 文件夹中的记录并显示出来，再把提交的内容放进 Firstmate 的收件箱。接单、派工与答复由 Firstmate 的主会话完成，主会话可以是 Claude Code，也可以是 Codex。

> [!IMPORTANT]
> 主会话需要保持运行。它关闭后仍可查看与提交，提交的内容会排队，等主会话再次启动后处理。

## 接入 Claude Code

**准备**

- macOS，已安装 `git`、`python3` 与 Node.js 22 或更新版本
- 已安装 [GitHub CLI](https://cli.github.com/)，并用 `gh auth login` 登录
- 已安装 [Claude Code](https://code.claude.com/docs/en/setup)，并已登录

**第一步：下载并连接。** 在同一个文件夹中依次运行：

```sh
git clone https://github.com/kunchenguid/firstmate
git clone https://github.com/Mach-Chan/mach-workbench
cd mach-workbench
node connect.mjs ../firstmate
```

终端会逐行列出已完成的设置，最后写明接下来的步骤。已有 Firstmate 时，跳过第一行，并把 `../firstmate` 换成它的位置。

**第二步：启动主会话。** 在第一步的文件夹中打开第二个终端窗口：

```sh
cd firstmate
claude
```

首次启动会询问是否信任这个文件夹，选择“Yes, I trust this folder”。随后发送第一条消息，例如“开始值守，持续等待网页提交”。Claude Code 会读取规则、检查所需工具，然后进入等待。缺少工具时，它会列出名称，经同意后再安装。

**第三步：启动网页。** 回到第一个窗口：

```sh
node server.mjs
```

打开 <http://127.0.0.1:18924>。

**第四步：确认连接。** 打开第三个窗口，进入 `mach-workbench` 文件夹：

```sh
node connect.mjs --check
```

三行都显示 `✓` 即为已连接。之后点选“新建任务”，写一件简单的事，例如“请只回复一句：连接成功”。在“提交记录”中，它会从“已送达”变为“已接单”，旁边显示答复。

<details>
<summary><b>没有连接上时</b></summary>

| 现象 | 处理方法 |
| --- | --- |
| `✗ 规则` | 重新运行 `node connect.mjs ../firstmate`，再重新启动 Claude Code |
| `✗ 收件监听` | 同上。缺少这一项时，空闲的会话可能收不到网页提交 |
| `✗ 主会话`，提示“未启动” | 确认 Claude Code 是在 Firstmate 文件夹中启动的 |
| `✗ 主会话`，提示“尚未进入等待” | 还没有发送第一条消息时，请先发送。否则 Claude Code 正在处理当前一轮，或停在询问权限的地方，请查看它的窗口 |
| 提交后一直没有答复 | 查看 Claude Code 是否在等待确认。没有时，向它发送“请处理收件箱” |

</details>

## 接入 Codex

**准备**

- macOS，已安装 `git`、`python3`、`jq` 与 Node.js 22 或更新版本
- 已安装 [GitHub CLI](https://cli.github.com/)，并用 `gh auth login` 登录
- 已安装 [Codex CLI](https://learn.chatgpt.com/docs/codex/cli)，并用 `codex login` 登录

**第一步：下载并连接。** 在同一个文件夹中依次运行：

```sh
git clone https://github.com/kunchenguid/firstmate
git clone https://github.com/Mach-Chan/mach-workbench
cd mach-workbench
node connect.mjs ../firstmate
```

终端会逐行列出已完成的设置，最后写明接下来的步骤。已有 Firstmate 时，跳过第一行，并把 `../firstmate` 换成它的位置。

**第二步：启动主会话。** 在第一步的文件夹中打开第二个终端窗口：

```sh
cd firstmate
codex
```

如果先提示更新，可以跳过。首次启动会询问是否信任这个文件夹，选择“Trust and continue”。随后显示“Hooks need review”，这些钩子来自 Firstmate 的 `.codex/hooks.json`，请先查看内容，再决定是否信任。选择“Continue without trusting”时，Mach 也可以使用。然后发送第一条消息，例如“开始值守，持续等待网页提交”。

**第三步：启动网页。** 回到第一个窗口：

```sh
node server.mjs
```

打开 <http://127.0.0.1:18924>。

**第四步：确认连接。** 打开第三个窗口，进入 `mach-workbench` 文件夹：

```sh
node connect.mjs --check
```

三行都显示 `✓` 即为已连接，发送第一条消息后可能需要几分钟。之后点选“新建任务”，写一件简单的事，例如“请只回复一句：连接成功”。在“提交记录”中，它会从“已送达”变为“已接单”，旁边显示答复。

> [!NOTE]
> Codex 在前台等待。窗口中会一直显示“Working”和一条运行中的命令，约每三分钟重新开始一次。这是正常现象，请不要中断。如果它结束了这一轮，网页提交要等到再次向它发送消息后才会处理。

<details>
<summary><b>让 Codex 在两轮之间安静等待</b></summary>

Firstmate 提供另一种等待方式，没有事情时不占用模型。它需要 Codex CLI 0.163.0 或更新的正式版本，并且要信任上面提到的钩子。启动 Codex 之前，在 Firstmate 文件夹中建立一个空文件：

```sh
touch config/codex-stop-park
```

删除这个文件即恢复默认方式。未能进入安静等待时，Codex 会改回前台等待，原因记录在 `state/.codex-park.json`。详细条件见 [Firstmate 的说明](https://github.com/kunchenguid/firstmate/blob/main/docs/configuration.md#codex-native-stop-park-configcodex-stop-park)。这种方式尚未与 Mach 一起试用。

</details>

<details>
<summary><b>没有连接上时</b></summary>

| 现象 | 处理方法 |
| --- | --- |
| `✗ 规则` | 重新运行 `node connect.mjs ../firstmate`，再重新启动 Codex |
| `✗ 收件监听` | 同上。缺少这一项时，空闲的会话可能收不到网页提交 |
| `✗ 主会话`，提示“未启动” | 确认 Codex 是在 Firstmate 文件夹中启动的，并且已经发送第一条消息 |
| `✗ 主会话`，提示“尚未进入等待” | 查看 Codex 的窗口：它可能仍在处理，或停在询问权限的地方。已经停下时，向它发送“请持续等待网页提交” |
| 提交后一直没有答复 | 查看 Codex 是否仍在前台等待。已经停下时，向它发送“请持续等待网页提交” |
| Codex 提示 GitHub 未登录 | 不影响提交与答复。可在普通终端中用 `gh auth status` 核对 |

</details>

## 由谁执行任务

主会话负责接单与分派，具体工作可以交给另一个程序。例如由 Claude Code 主持，任务交给 Codex 完成。

| 位置 | 作用 |
| --- | --- |
| 新建任务时的“执行方式” | 只对这一项任务有效，可选 Claude Code、Codex 或自动 |
| “组织”中各部门的默认设置 | 任务没有指定执行方式时使用 |
| Firstmate 文件夹中的 `config/crew-harness` | 写入一个词：`claude` 或 `codex`。没有这个文件时，与主会话使用同一个程序 |

选用的程序需要已经安装并登录。

## 写给 Firstmate 的规则

Firstmate 本身并不了解 Mach。因此 `connect.mjs` 会把一段简短的规则加入 Firstmate 文件夹的 `data/captain.md`，Claude Code 与 Codex 在每次启动时都会读取这个文件。规则写明怎样回复每条提交，怎样列出选项以便网页显示按钮，以及怎样记录处理结果。

全文见 [docs/firstmate-rules.md](docs/firstmate-rules.md)。`data/captain.md` 中原有的内容保持不变，`node connect.mjs --undo` 会移除这段规则。

## 各个页面

### 像素办公室

每位同事对应一项任务，按部门就座。点选同事可以查看进展，窗外的天色随本机时间变化。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-office-dark.png">
  <img src="docs/images/view-office.png" alt="像素办公室页面">
</picture>

### 专注办公室

只保留办公室、待答复的问题和进行中的任务。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-focus-dark.png">
  <img src="docs/images/view-focus.png" alt="专注办公室">
</picture>

### 待我处理

问题附有选项、建议和理由。点选一项即可答复，也可以自行填写。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-answer-dark.png">
  <img src="docs/images/view-answer.png" alt="用按钮答复问题">
</picture>

### 新建任务

写明标题与说明，再选择部门和执行方式。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-new-task-dark.png">
  <img src="docs/images/view-new-task.png" alt="新建任务">
</picture>

### 完整对话

查看执行端在会话中写下的内容，并在同一处补充说明。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-conversation-dark.png">
  <img src="docs/images/view-conversation.png" alt="任务的完整对话">
</picture>

### 提交记录

每条答复都显示处理结果：处理中、已完成，或未完成及其原因。无人接单的任务可以撤回，等待过久时会有提示。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-results-dark.png">
  <img src="docs/images/view-results.png" alt="提交记录与处理结果">
</picture>

<details>
<summary><b>更多页面：工作总览、2D 工作流、已完成</b></summary>

**工作总览**：各部门的任务，可切换为总览、看板或时间线。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-work-dark.png">
  <img src="docs/images/view-work.png" alt="工作总览">
</picture>

**2D 工作流**：每项任务进行到哪一步。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-flow-dark.png">
  <img src="docs/images/view-flow.png" alt="2D 工作流">
</picture>

**已完成**：最近完成的任务与报告。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/view-done-dark.png">
  <img src="docs/images/view-done.png" alt="已完成的任务">
</picture>

</details>

## 读取与写入

> [!TIP]
> Mach 只监听 `127.0.0.1`。网页不连接外部地址，也不上传数据。Claude Code 与 Codex 仍会按各自的方式连接模型服务。

| 内容 | 位置 | 方式 |
| --- | --- | --- |
| 任务、进展、报告与交付文件 | Firstmate 文件夹的 `data/` 与 `state/` | 读取 |
| 任务对话 | `~/.claude/projects` 与 `~/.codex/sessions` | 读取，只显示与登记任务对应的会话 |
| 网页提交 | Firstmate 的收件箱 `state/inbox/` | 通过 Firstmate 自带的 `bin/fm-inbox.sh` 写入 |
| 部门设置、已撤回的任务与对话索引 | `mach-workbench` 的 `var/` | 读取与写入 |
| 连接设置 | 本文件夹的 `config/local.json`；Firstmate 文件夹的 `data/captain.md`、`data/backlog.md`、`data/mach-results/` 与 `state/mach-inbox.check.*` | 由 `connect.mjs` 写入，处理结果由主会话追加 |

页面会隐去常见格式的口令与密钥，但不能识别所有写法。请不要把页面开放到公共网络。

<details>
<summary><b>设置项</b></summary>

`connect.mjs` 会写入 `config/local.json`，也可以参照 [config/local.example.json](config/local.example.json) 自行填写。环境变量优先。

| 环境变量 | 文件中的名称 | 含义 |
| --- | --- | --- |
| `DESK_FM_HOME` | `firstmate` | Firstmate 文件夹 |
| `DESK_PORT` | `port` | 端口，默认 `18924` |
| `DESK_VAR` | | 保存部门设置、已撤回的任务与对话索引的文件夹 |

更换端口：`node connect.mjs ../firstmate --port 18930`。

在后台运行：`bin/ctl.sh start`、`bin/ctl.sh status`、`bin/ctl.sh stop`。

部门名称可在网页中修改，自动归类的依据在 [config/org.json](config/org.json)。接口说明见 [docs/API.md](docs/API.md)。测试命令为 `npm test`。

</details>

## 使用限制

- 只在 macOS 上使用与检查过。
- 供一个人在一台计算机上使用，没有账号与权限管理。
- 答复取决于主会话。主会话在窗口中等待确认时，网页提交也会等待。
- 任务对话读取自 Claude Code 与 Codex 的本机会话文件。它们的格式变化后，对话可能暂时无法显示，其余页面不受影响。
- 界面只有简体中文。

## 常见问题

<details>
<summary><b>提示“端口已被占用”</b></summary>

换一个端口：`DESK_PORT=18930 node server.mjs`。示例使用 `node demo.mjs 18931`。

</details>

<details>
<summary><b>能否只看，不接入 Firstmate？</b></summary>

可以，运行 `node demo.mjs`。真实任务需要 Firstmate。

</details>

<details>
<summary><b>能否同时使用 Claude Code 与 Codex？</b></summary>

可以。一个 Firstmate 文件夹同时只有一个主会话，任务可以交给任意一个程序执行，见“由谁执行任务”。

</details>

<details>
<summary><b>怎样断开？</b></summary>

在 `mach-workbench` 文件夹中运行 `node connect.mjs --undo`，再重新启动主会话。已有任务与报告保持不变。

</details>

<details>
<summary><b>使用 Mach 是否额外收费？</b></summary>

Mach 不调用模型。主会话处理提交、执行端完成任务时，会使用 Claude Code 或 Codex 账号的用量。

</details>

## 致谢

- [Firstmate](https://github.com/kunchenguid/firstmate)：任务的接收、分派与记录由它完成。
- [Pixel Agents](https://github.com/pixel-agents-hq/pixel-agents)：办公室的绘制引擎与人物素材来自这个项目，修改内容见 [docs/pixel-agents-changes.md](docs/pixel-agents-changes.md)。
- [MetroCity](https://jik-a-4.itch.io/metrocity-free-topdown-character-pack)：上述人物素材的原作，作者 JIK-A-4。

## 许可证

Mach 的自有代码采用 [MIT 许可证](LICENSE)。第三方部分适用各自的许可证，见 [THIRD-PARTY.md](THIRD-PARTY.md)。
