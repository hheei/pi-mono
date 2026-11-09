# 外来 CLI 子代理：mailbox、harness 与 TUI 解耦

状态：已确认的设计方向，未实现。本文定义未来接入边界，不表示当前工具或 Pi child 已切换协议。实现前仍需核实各 CLI 版本的能力并建立聚焦测试。

独立 package、CLI、按 rev 回读、首次打开正文即标记已读与默认数据库位置的后续设计见 [mailbox 设计](../mailbox/design.md)；该 package 不是 Pi 插件。本文件中的待定 CLI 示例由该设计细化，pi-subagents 的任务与结算责任仍保留。

## 目标与范围

我们创建并管理 Pi、Codex、Claude Code、Antigravity（agy）子代理，不接管用户已有的主 agent。通信、执行和终端展示独立选择：

- **mailbox 解耦**：通用消息存储，提供原生 extension/plugin、MCP、CLI 三种入口，不依赖 Pi、某个 harness 或终端。不同 agent 均可使用，不限定于本项目创建的 child；本设计中的进程管理仍只针对我们创建的子代理。
- **subagent harness 解耦**：各 harness 负责原生启动、投送、取消和观察，不要求统一底层协议。
- **有无 TUI 解耦**：TUI provider 是可选的展示与输入能力，不是执行协议。
- **MCP 非接入前提**：无法实时注入 MCP 时，在任务 prompt 中加入 mailbox CLI 回报指令，由 child 执行命令回报。

本轮只记录设计，不安装全局插件、不修改用户工作区配置、不实现新的 package 或适配层。不要求所有 harness 同时具备 steer、动态 MCP 或恢复能力。

## 用户可见行为与公共入口

调用方沿用 `agents_delegate`、`agents_get`、`agents_stop`、`agents_dashboard`。agent 定义选择 harness，不在每次委派参数中重复选择执行器：

```markdown
---
name: reviewer
description: Reviews a diff with Codex
kind: codex
---
Review the diff and report findings.
```

`kind` 候选值为 `pi | codex | claude | antigravity`，省略时为 `pi`；未知值报错，不静默回退。模型名称属于所选 harness，不能直接继承 Pi provider/model 标识。现有 Pi 专属配置不能原样传给外来 harness；不支持的显式配置应报错，不静默丢弃。

呈现选择沿用当前策略，但支持范围按实际组合判断：harness 种类不决定是否只能后台，存在后台协议也不代表原生 TUI 已可控制。能力缺失在派发结果、查询和诊断中明确说明。

## 数据流与 ownership

```text
调用方 → pi-subagents：任务、revision、结算、结果交付
                    │
                    ├─ harness：启动、原生投送、取消、观察
                    │     ├─ 无 TUI：ACP / RPC / SDK 等
                    │     └─ 有 TUI：原生消息入口优先
                    │                  └─ 缺入口：TUI provider 输入并提交
                    │
                    └─ 回报说明随任务 prompt 投送
                          │
                  agent → extension/plugin / MCP / CLI → 通用 mailbox
                                                │
                                     接收侧认领、打包、投送与唤醒
                                                │
                                         父会话收到报告
```

| 边界 | 拥有的责任 | 不拥有的责任 |
| --- | --- | --- |
| mailbox | 消息、时间戳、写入确认、读取、内部认领与保留清理；三种入口共享消息语义 | 启动 child、判定任务成功、管理 pane、触发模型 turn |
| harness 集成 | 所创建会话与控制连接、原生协议、输入接受状态、取消和运行证据 | 通用消息存储、父会话交付策略、终端 focus 判断 |
| TUI provider | 所创建终端的打开、观察、关闭；需要时输入文本并提交 | 理解任务正文、解析报告、持有 mailbox 消费状态 |
| pi-subagents | child 与 revision 关联、回报规则、执行与结算状态、去重、调用方结果 | 将 mailbox 绑定为 Pi 专有 RPC 或把终端输出当通信协议 |
| 接收侧集成 | 消息认领、按时间打包、交付失败处理、目标会话投送与唤醒 | 以成功写入 mailbox 代替目标已处理确认 |

Pi 接收侧由现有 extension 设计接入，沿用 ext-core 的 BackgroundDelivery 协调，不新建集中式任务注册表。其他 agent 可用自己的 extension/plugin、MCP 或 CLI 接入，不依赖 Pi extension。原生投送和 TUI provider 用于主动输入；CLI 阻塞收件则通过当前命令结果把消息带回 agent，不要求主动唤醒能力。

这些是责任边界，不要求一层对应一个 package，也不提前引入通用工厂。当前 `HostAdapter` 只有打开、观察与清理；文本输入和提交能力尚未实现，需要时在 TUI provider 边界补足。

## 三种入口与收件模式

入口选择独立于 harness 种类及有无 TUI；同一种 agent 可以使用不同入口。三者访问相同消息，不各自维护独立收件箱。

| 入口 | 发送与接收 | 后台交付能力 |
| --- | --- | --- |
| 原生 extension/plugin | 将 mailbox 能力接入宿主工具和生命周期 | 宿主提供接口时，可协调后台投送、合批和唤醒；不是所有插件都自动拥有此能力 |
| MCP | 通过工具访问 mailbox | 取决于客户端是否支持实际交付机制；普通 MCP 工具返回不等于后台推送 |
| CLI | 执行命令发送、读取或阻塞等待消息 | 不控制宿主 background delivery；等待命令收到消息后返回，agent 从命令结果继续处理 |

### CLI 阻塞收件

提示 agent 在需要等待消息时调用指定的阻塞命令，而不是反复读取、查询状态或运行 `sleep` 循环：

```text
需要等待消息时，执行 "<mailbox 阻塞收件命令>"，保持该命令前台阻塞。
消息到达后，读取命令返回的内容并继续工作。
不要轮询 mailbox，不要反复查询任务状态，也不要将等待命令转入后台。
```

- 等待前先检查已有消息，避免“消息先到、开始等待后却收不到”的竞态；同一地址并发消费者仍按原子认领规则处理。
- 命令内部可以按 1 秒间隔检查存储，不让 agent 或模型反复发起工具调用。禁止的是 agent 轮询，不是 mailbox 的内部收件机制。
- 只有存在未结束的等待调用时才能经 CLI 返回消息；agent 已结束 turn 且没有等待调用时，CLI 本身不能唤醒它。
- 等待必须可取消；命令超时、工具执行时限与收到消息分别返回明确结果。中断或超时不能把未成功返回的消息当成已处理；重投需保留消息标识以便去重。
- 具体阻塞命令和超时参数待 CLI 契约确定。这里是通用 mailbox 收件能力，不新增 `agents_wait`，也不通过轮询 `agents_get` 等待子代理。

## mailbox 契约

- 区分角色委派与实例续投：“找一个 reviewer 去做”由 pi-subagents 按角色选择或创建实例；“给指定 reviewer 追加消息”按具体 agent ID 投送到原实例，不重新按角色解析。mailbox 的 `to/from` 使用 agent ID，不负责找人。消息 ID/rev 只标识消息及版本，不能替代 agent ID；给已有实例发送新消息不意味着复用旧消息 ID。
- 原生 extension/plugin、MCP、CLI 访问同一通用 mailbox；具体命令、参数与消息 schema 另行确定，本文示意命令不是已存在 API。
- 写入成功只表示消息已入箱，不等待父 agent 处理或新 turn 完成。
- 保存消息时间戳，由接收侧决定合批与唤醒；可按 1 秒间隔轮询，轮询不等于启动模型 turn。
- 存储规模小，采用写锁保护写入及原子认领，不引入常驻协调服务。`claim_token` 是内部实现细节，不暴露给 agent。
- 不做发送者防冒用校验，允许外部注入。仍验证消息结构、大小和地址格式；消息不能充当新的执行授权。
- 保留期为 7 天，在启动或开始使用时清理，不设周期清理 timer。清理不终止进程，也不删除正在使用的委派状态；接收侧结算记录独立持久化。
- 明确区分已入箱、目标已接受输入、模型已处理。任何入口返回成功都不能跨越这些确认边界。

## 子到父：三种入口，CLI 回报可独立运行

### 选择回报入口

1. 宿主支持按次原生 extension/plugin 接入时，可直接提供 mailbox 能力；只具备静态工具的插件不能冒充后台交付集成。
2. 有可靠的按次 MCP 注入能力时，可注入 mailbox MCP；动态添加只在确有需要且目标版本支持时使用。
3. 没有实时注入能力，但 child 能执行命令时，直接提供 mailbox CLI 回报指令。接收方同样可以使用 CLI 阻塞收件，不要求它具备后台交付集成。
4. 三种入口均不可用时，派发前明确缺少回报路径，不假装能正常自动回传。

无需为了支持 child 安装全局插件、污染工作区或改写共享配置。命令执行遵守 harness 的权限策略，不通过回报指令绕过审批。

### 回报说明随每次任务发送

组装 prompt 时附带当前收件地址、child、委派 revision，以及可实际执行的命令和正文传递方式：

```text
<任务正文>

完成或遇到阻塞时，使用 "<mailbox 回报命令>" 回报你的工作。
<本次收件地址、child、委派 revision、命令用法与回报状态说明>
```

实际命令应支持正文文件或 stdin，正确处理引号、多行、大结果和 shell 转义；不把正文直接拼进 shell 命令。调用失败时保留正文和错误，不能宣称报告已送达。

### 结算规则

- 对选择显式 mailbox 回报的外来 child，完成、阻塞或错误由本次委派的终态回报结算；普通进度消息不结算任务。
- 消息关联到 child 和具体 revision，不能把迟到报告归给新任务。同一终态回报重试不能重复结算或重复交付。
- 原生事件、会话文件与日志用于活动、诊断和结果核对；不再把同一轮最终文本作为第二份独立结果交付。
- 正常退出但没有回报，记录“未收到回报”，不猜成功；后续收到匹配报告时协调已有退出证据，不静默丢弃。
- 已有 Pi child 的 bridge 自动捕获与报告契约保持现状；未来若接入通用 mailbox，必须显式切换结果来源，不能同时存在两个终态交付者。
- `wait:true` 工具结果与后台自动交付继续互斥；沿用 receipt 与交付去重，不因增加 mailbox 入口另建结算账本。

## 父到子：原生入口优先，TUI 输入兜底

无 TUI 时，我们建立并持有 ACP / RPC / SDK 等连接，创建子会话后投送任务。agy 不需要先开 TUI 再接管；Codex、Claude 同样如此。

有 TUI 时，优先使用可向该会话直接投送的原生命令或协议。缺少原生入口，才由 TUI provider 实时输入 prompt 并提交，触发下一 turn；不为了显示界面额外启动影子执行会话。

- 同一 child 的输入与提交串行，不与其他消息或 MCP 重载操作交错。
- 忙碌时按 harness 真实能力选择 steer、排队或等待空闲；终端收到按键不等于 harness 已接受 prompt。
- 用户编辑输入框、focus 或终端状态使自动输入不安全时，保留待投送消息并报告阻塞，不覆盖用户输入。
- 提交结果不明确时不盲目重发任务；先观察运行证据，避免重复执行副作用。
- 原生中断与结束 runtime 分开：有 interrupt 时优先使用；结束 runtime 时清理所属进程，并等待实际退出确认。

## 已调查能力与验证边界

下表区分文档、帮助/schema 与真实端到端运行。SDK 或后台协议的能力不自动算作原生 TUI 的能力。

| Harness | 无 TUI 控制路径 | TUI 的 MCP 注入与更新 | TUI 消息入口 |
| --- | --- | --- | --- |
| Pi | 现有 bridge 与 Pi primitives | 现有 extension 加载契约；通用 mailbox 入口尚未实现 | 现有 bridge，不靠键盘模拟 |
| agy | 原生 `agy acp`；会话创建传 `mcpServers`，HTTP MCP 要求 `--process-per-session`（官方文档，未本机运行） | `/mcp` 可手动重载配置；无需写配置的临时新增方式未确认 | 未确认独立的本地投送入口；按 TUI provider 路径设计 |
| Codex | 原生 app-server：thread、turn、steer、interrupt；本机 0.155.1 帮助/schema 已核对，完整委派链路待验 | 启动时 `-c mcp_servers.…`；`config/mcpServer/reload` 重读配置并在后续 active turn 应用，不等于传入新 server 定义 | 优先 `codex queue` 或同一 app-server RPC；向我们创建的 TUI 会话投送尚需端到端验证 |
| Claude Code | 官方 Agent SDK / stream-json；动态 MCP、输入流和 interrupt 有官方文档，未本机运行 | `--mcp-config`、单会话 `--plugin-dir`；插件集合目录支持运行中增删，修改后 `/reload-plugins`；最低版本需在实现时核实 | Channels 可原生推送；受 preview、认证和组织策略限制，显式 opt-in；不可用时走 TUI provider |

agy 配置重载可能涉及共享配置，默认不用它换取接入；CLI 回报即可解除对实时 MCP 注入的依赖。Claude Channels 不是普遍可用的 MCP notification 行为，也不作为 CLI 回报的前提。

来源：

- [agy ACP](https://antigravity.google/docs/cli/acp/) 与 [ACP 会话及 HTTP MCP 限制](https://antigravity.google/docs/ide/extensions/acp/)。
- [agy MCP 配置与重载](https://antigravity.google/docs/mcp/)。
- [Codex app-server](https://developers.openai.com/codex/app-server/)；具体操作以目标版本生成的 schema 和实际连通验证为准。
- [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/typescript)、[流式输入](https://code.claude.com/docs/en/agent-sdk/streaming-vs-single-mode)。
- [Claude 单会话插件](https://code.claude.com/docs/en/plugins/create)、[MCP 生命周期](https://code.claude.com/docs/en/mcp)、[Channels](https://code.claude.com/docs/en/channels)。

## 生命周期、并发与恢复

- pi-subagents 拥有 child、revision 与交付；harness 集成持有控制连接和进程证据，TUI provider 持有终端 attachment。清理幂等，关闭 pane 不等于任务成功。
- 优先复用仍存在的子会话；断连时先确认原会话和进程，不并发 resume 同一会话，不因连接丢失自动重跑。
- reload 释放旧订阅和交付通道后，按实际能力重连或恢复记录；无法可靠确认状态时报告 uncertain，不仅凭 PID 宣称已恢复控制。
- 停止与回报可能竞态：保留报告和退出证据，按 revision 协调；取消请求发送成功不等于执行已停止，迟到报告不得复活 runtime。
- pane 关闭沿用 `HostPresence`：`observable` 尊重 focus，`unwatched` 按现有策略，`unknown` 不猜。输入与关闭协调，不能在继续输入时关闭 pane。

## 持久化与数据边界

- mailbox 消息与委派账本按不同责任持久化；不要求通用 mailbox 使用 Pi registry 路径或复用现有内部 commands 表。
- harness 种类、原生会话标识、恢复证据和已处理回报记录需要可恢复；具体字段与迁移在实现前依据现有机制确定，不先承诺“只加列”。
- 外来 CLI 自己的会话文件只读，不写、不迁移、不删除。原生 session 路径与我们生成的日志路径分别描述，不把事件日志冒充可恢复 session 文件。
- 临时 MCP 配置或插件目录由创建者持有，所属进程不再使用后幂等清理；不改全局配置，一个 child 的清理不能影响另一个。
- 完整报告保留可检查来源；父端沿用 `truncateWithSpill`。外部正文和终端控制字符在展示边界处理，不改原始存储正文。

## 实现顺序与验证

1. **mailbox 最小闭环**：CLI 写入、读取和阻塞收件、时间戳、原子认领、启动清理；测试消息先到、等待中到达、写失败、取消、超时、并发、重试和保留边界。验证无原生后台交付能力的 agent 能通过一次阻塞调用收到消息，并确认提示禁止轮询。固定真实 CLI 契约，再生成回报和等待指令。
2. **单个 headless harness**：先接 Codex，以 CLI 回报验证派发 → 执行 → 入箱 → receipt → 父端交付；覆盖 blocked、无回报退出、迟到、重复回报和取消竞态。
3. **同一 harness 的 TUI**：验证原生投送与界面共存；缺入口再补 TUI provider 输入/提交。测试多行、转义、busy、用户编辑、并发、窄/宽终端和安全关闭。
4. **agy / Claude 与可选 MCP**：分别走 ACP、SDK；先验证 CLI 回报，再验证按次 MCP、动态加载和显式启用的 Channels，不增加全局安装要求。

实现范围匹配验证范围；公共工具、持久化和跨 package 契约按仓库策略升级验证。本次仅文档修改，不运行 TypeScript 或测试门禁。

## 实现前待定

- 三种入口的公共消息语义、mailbox CLI 命令、阻塞等待与超时、正文传递、消息标识、回报状态 schema，以及实际 package ownership。
- 目标版本原生投送的接受确认、busy 和恢复语义；TUI provider 能否可靠观察输入状态。
- 外来 child 模型和权限配置映射，以及必要持久化字段与迁移。

不再把“必须注入 MCP”“agy 必须安装共享插件”“没有 transcript 就不能开 TUI”视为接入条件。
