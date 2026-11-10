# pi-subagents 范围与实施路线

本文记录用户目标、范围与验收边界。运行时合同见 [spec.md](spec.md)，后续重设计见 [待办](../TODO.md)。

## 用户目标

提供一个独立安装的 `@hheei/pi-subagents` concrete extension，使主 Pi 能够：

- 创建多个拥有独立 Pi session 的 child，默认在 Herdr 或 cmux 的 panel 里运行它们的原生 Pi TUI；
- 查看、发送消息和停止 child（没有 host 时 child 运行在无终端的 headless RPC 模式）；
- 接收 child 主动发给 parent 的进度、发现、决策请求和阻塞信息；
- child 的 panel 被关闭或 idle 回收后保留同一 session 与身份，后续 send 用同一 session 拉起新 runtime，不重放中断的 turn；
- parent reload/restart 后重连仍存活的 child，并清理确认已结束的 runtime；
- 重新打开这个父会话时，在 `before_agent_start` 之前回到该会话本来的 subagent 账本，而不是等模型去开 panel（§6.7）。

V1 不是 workflow engine、scheduler、任务 DAG 或自制 multi-agent UI。

## 明确不做

V1不包含：

- nested/recursive subagents、batch spawn或workflow API；
- scheduler、mission、council、review loop或task DAG；
- 自动worktree管理、cost-based interruption或通用budget engine；
- custom transcript/TUI/renderer、terminal scraping或token streaming relay；
- activity sidecar、session JSONL 轮询或基于缺文件的 stall ping；
- 因 idle 回收或 `intent=stop` 自动打开 panel，或自动重放中断任务和未确认消息；宿主重启回灌只拉回当时仍有 attachment 的 panel（§6.7），不是模型工具；
- 阻止用户直接原生`/resume`同一session；
- durable event ledger、process history、handoff history或通用cross-extension message bus；
- 未定义语义的agent字段和兼容旧Pi/subagent实现的shim。

## 完成定义

V1完成必须满足：

1. 多个child可并行后台运行，parent可spawn、inspect、send、接收report和stop。
2. child对话由真实Pi session持久化，首次落盘、损坏、丢失和断线路径不会生成错误的新身份或静默重放。
3. parent reload/restart 优先 adopt 仍持有进程锁的 child；进程锁 + registry runtime identity 保证受管理路径不会出现第二个受管 runtime。
4. Herdr/cmux panel 里运行 child 的原生 Pi TUI；panel close、进程崩溃、idle 回收和 session switch 都符合本规格（身份与 session 保留，不重放中断的 turn）。重新打开父会话时，§6.7 的账本在 `before_agent_start` 前恢复。
5. 失败、取消、stop与handoff race均在有限deadline内可见结束，不死锁transition queue。
6. effective model/provider/resources和host选择可观察，无静默routing。
7. focused tests 覆盖运行时与统一 API 规格的验收；受影响文件通过Biome、typecheck及对应Vitest。
8. package README、架构文档、`spec.md`和实际public contract一致，不包含过时兼容路径。
