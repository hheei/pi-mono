# mailbox：独立消息箱与 CLI

状态：设计已确认，尚未实现。目标是最小可运行消息箱，不是通用消息中间件。

## Package

- 路径 `packages/mailbox`，npm 名 `@hheei/mailbox`，命令 `mailbox`。
- TypeScript 编译为 Node 可直接运行的 ESM，最低 Node `22.19.0`。
- 使用内置 `node:sqlite`，不引入数据库或 CLI 框架。
- **不是 Pi 插件**：没有 `pi.extensions`，不依赖 Pi host、ext-core 或 pi-subagents。
- 首版只有 library + CLI。MCP 后续复用 library，原生 extension/plugin 由各宿主集成，不预建适配框架。

## 职责

```text
原生 extension/plugin ─┐
MCP ──────────────────┼→ mailbox library → SQLite
CLI ──────────────────┘
```

mailbox 只负责消息存取与等待。不负责 agent 启动、任务状态、后台交付、模型唤醒或 TUI。

不同 agent 可访问同一数据库，`to/from` 使用具体 agent 的 ID，由调用方提供；`reviewer`、`coordinator` 是职业，不能据此确定某个 agent。agent ID 不需要在 mailbox 注册，不是文件路径或网络地址。不校验发送者身份，允许外部注入。

必须区分三个标识：

| 标识 | 用途 | 责任归属 |
| --- | --- | --- |
| 角色，例如 `reviewer` | 找一个此类 agent 去执行任务 | pi-subagents 等委派方选择或创建具体实例 |
| agent ID | 向指定实例追加输入，继续该实例的会话 | 委派方负责运行时投送；mailbox 的 `to/from` 使用此标识 |
| 消息 ID + rev | 打开某条消息的最新或历史版本 | mailbox 存储与读取 |

“找一个 reviewer 去做”按角色委派；“给指定的 reviewer 追加消息”按 agent ID 续投，不重新按角色找人。两者不是同一个寻址入口。角色解析和进程启动不进入 mailbox。

向已有 agent 发一条新消息，仍分配新的消息 ID；只有明确追加同一条消息的版本时才复用消息 ID 并增加 rev。agent ID 与消息 ID 不能混用，实例会话也不等于某一条消息。

默认数据库为 `~/.config/agent-mailbox/state.sqlite`，`~` 从当前用户 home 展开；`--db` 可覆盖。不按平台或 XDG 环境变量切换默认位置。首版不增加环境变量、配置文件或工作区自动发现。

## 消息 ID 与版本

一条消息有一个 ID，可以追加多个 rev。`rev` 是同一消息的版本，不是 agent 收件箱里的消息序号。

| 字段 | 含义 |
| --- | --- |
| `id` | 消息 ID，6 位随机小写 hex，无前缀，例如 `a3f9c2`；数据库主键冲突时重新生成，追加版本和重投不变 |
| `rev` | 同一消息内从 1 开始递增的版本号 |
| `to` | 收件 agent ID，同一消息的各版本不变 |
| `from` | 可选，发件 agent ID，由发送方填写，同一消息的各版本不变 |
| `body` | 此版本的文本正文，写入后不可变 |
| `createdAt` | 此版本入箱的时间戳 |
| `acknowledged` | 此版本是否已打开正文；首次 `read` 后为 `true` |

新消息分配随机 ID 和 rev 1。追加版本保留 ID，在同一写事务内分配下一个 rev 并保存正文；并发追加不能取得相同 rev。不覆盖旧版本，不因清理旧版本重置尚存消息的 rev。

不公开 `expiresAt`，不增加 topic、metadata、correlationId 或 inReplyTo。调用方需要任务 ID、任务 revision 或结果状态时，自行放入正文，mailbox 不解释。消息 rev 不替代任务 revision。

## CLI

以下命令是目标契约，尚不可运行；`<to-agent-id>`、`<from-agent-id>` 是具体 agent 的标识，不是职业名：

```bash
mailbox send <to-agent-id> <from-agent-id> --body-file task.txt
mailbox send <to-agent-id> --body-file - < report.txt
mailbox send <to-agent-id> --id a3f9c2 --body-file updated-report.txt
mailbox receive <agent-id>
mailbox receive <agent-id> --timeout 0
mailbox receive <agent-id> --timeout 300
mailbox read a3f9c2
mailbox read a3f9c2 --rev 3
```

- 位置参数：`send <to> [from]`、`receive <agent-id>`、`read <message-id>`。`to` 必填，`from` 可省略；不提供 `--to`、`--from` 或 `--address`。`read` 必须指定消息 ID，不接受收件 agent ID 或职业名。
- `send`：写入提交后返回 `{ id, rev }`，不等待对方处理。不带 `--id` 创建新消息；带 `--id` 向已有消息追加版本，`to` 必须与原消息一致，省略 `from` 时沿用原值，显式提供时必须一致。消息不存在则报错，不以指定 ID 新建。正文用 `--body` 或 `--body-file`，二者互斥；文件名 `-` 表示 stdin。
- `receive`：先尝试原子认领一条发给该 agent 的未读消息版本，没有则前台阻塞。返回 `{ message }`，只含不带 `body` 的摘要，包括 ID 和 rev，不标记已读。`--timeout` 单位秒，省略则等到收件或取消；`0` 表示只检查一次，没有消息返回 `{ message: null }`；正数表示最长等待时间，到期返回 `{ message: null, timedOut: true }`。已有可用版本立即返回，包括 timeout 为 0 时。
- `read`：打开指定消息的正文，返回完整 `{ message }`，同时标记该版本 `acknowledged: true`。不传 `--rev` 或传 `latest` 时读取当前保留的最新版本，包括已读版本；正整数指定历史版本。ID 或版本不存在则 `{ message: null }`，不回退到其他消息或版本。

只保留 `send / receive / read`，不提供独立 `wait` 或 `ack`。重复 `read` 返回同一版本的正文，不创建新 rev。回读不需要重新认领。

stdout 输出 JSON，stderr 输出错误。成功和等待超时退出码 0，参数错误 2，执行错误 1；signal 按常规退出。

## 收件、打开与回读

- 同一收件 agent ID 的接收者竞争未读版本，不广播；优先选择最早入箱的可用版本，不把多个未读版本合并成最新版本。`read` 默认最新与待收件顺序分开；收到摘要后应按返回的 ID 和 rev 打开。
- 一次短 SQLite 写事务原子认领，等待期间不持有写锁。认领以 `(id, rev)` 区分版本。
- 认领暂时保留 5 分钟；未打开正文，到期后可再次收取。只存内部时间戳，不启动回收 timer，不提供续租或时长配置。
- agent 不接触内部 claim token。取消时释放仍属于本次调用的认领，不能释放后来者的认领。
- `read` 原子读取并标记所选版本已读、清除该版本的认领，不要求原始认领仍有效。读取旧 rev 不会将新 rev 标记已读。新追加的版本始终未读，旧版本的已读状态不变。
- 并发回读允许返回同一正文，调用方按 `(id, rev)` 去重。已读版本不会再次作为待收件返回。
- 打开正文不代表任务已处理成功或结果已交付。首次打开后进程崩溃、输出失败或下游处理失败时，仍可按相同 ID/rev 回读；mailbox 不自动重投已读版本。需要可靠任务交付的集成自行持久化接管与处理状态。
- 已读版本保留正文及原有 ID/rev，直到既定的 7 天启动清理删除；回读不延长保留期。

只承诺保留期内未读版本可重投，不承诺 exactly-once。不内建发送重试、死信队列、订阅、广播、路由规则或自动任务状态。

## 阻塞等待

命令内部每秒检查一次；已有可用版本立即返回。支持取消、超时与数据库连接关闭，处理 stdout 写入失败。没有常驻 daemon，也不要求网络服务。

给 agent 的指令：

```text
需要等待消息时，运行指定 mailbox receive 命令，保持前台阻塞。
收到摘要后，运行 mailbox read <返回的消息ID> --rev <返回的rev> 打开正文；打开即标记该版本已读。
需要回顾某条消息时，指定消息 ID；不传 --rev 会读取该消息的最新版本，传 --rev 可回读旧版本。
不要反复用 --timeout 0 轮询收件箱，不要反复查状态，不要用 sleep 循环或把 receive 转到后台。
```

CLI 不控制宿主 background delivery。只有命令仍在等待时，消息摘要才能经工具结果返回；没有等待调用时不会自动唤醒 agent。

## 存储与清理

- 独立 SQLite 文件，使用 WAL、参数化 SQL 和短写事务；不加全局文件锁。
- 打开数据库时清理入箱超过 7 天的版本，包括未读版本。不设清理 timer、不自动 VACUUM。
- 保留期按每个版本自己的 `createdAt` 计算，追加新版本不延长旧版本的保留期。某条消息全部版本被清理后，该 ID 不再可读或追加；需要发送时创建新消息。
- 不建立过期字段或额外过期扫描；运行中的实例按实际存储收件，7 天是启动清理规则，不是精确失效时刻。
- 校验必要输入类型和非空 agent ID，保留取消、错误传播与连接清理；不预建 schema/migration 框架、通用校验层或大小配置。
- 不读取、迁移或复用 pi-subagents 的数据库与 `commands` 表。

## 实现顺序

1. library + CLI：两个独立 Node 进程完成发送、追加版本、阻塞收件、首次打开标记已读，以及指定 ID/rev 回读。
2. MCP：同样的三个操作，不添加另一套消息语义。
3. Pi 原生接收侧：由集成方负责合批与 BackgroundDelivery，再逐项迁移 pi-subagents 的通信；任务、revision、receipt、ownership 和结算留在 pi-subagents。

最少验证：同一消息并发追加的 rev 分配、默认最新与指定旧版本、read 必填消息 ID、首次 read 标记所选版本已读及重复读取、旧版已读与新版未读互不影响、并发认领、消息先到、等待取消/超时、打开前崩溃后重投、打开后回读、7 天按版本清理，以及打包后用 Node 独立运行。先让这些路径跑通，不增加无消费者的功能。

相关设计：[外来 CLI 子代理](../pi-subagents/foreign-cli-children.md)、[pi-subagents 内部解耦](../pi-subagents/internal-decoupling.md)。
