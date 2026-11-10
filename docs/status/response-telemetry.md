# Response Telemetry

## 目标

`@hheei/pi-status` 在 Pi host 的交互式 session 中显示每个成功 assistant response 的输入 token、输出 token、缓存读取、TTFT（首字耗时，包含思考 token）与输出速率。

## 边界

- Pi host：拥有 agent、turn、message event 与通知 UI。
- ext-core：提供 session-scoped response telemetry backend，负责事件订阅、当前 session 校验与清理。
- `pi-status`：唯一 concrete extension；在 lifecycle 内启动和销毁 backend。

## 行为

- 仅 `tui` mode 显示；RPC、JSON、print 不显示。
- `turn_start` 与 `agent_start` 不清空上一条完成指标：正在进行的请求期间 bottom rail 继续显示上次结果，长时间工具调用也不会中途消失。
- 每个完整的 assistant response（普通回答或包含工具调用的回答）在 `message_end` 更新 usage、总耗时与输出速率，并覆盖上一条。
- 一次 agent run 结束后 15 秒隐藏当前行；下一个 response 会重新开始显示。
- 完成指标使用当前 editor border 的颜色，不新增通知或纵向空间。
- 显示格式为 `↑输入 ↓输出 ⇲缓存读取 󰔛TTFT 󰓅速率`：各段之间都只用一个空格，TTFT 按阈值着色（<5s success、5-15s warning、≥15s error），其余段用 dim。
- `error` 与 `aborted` assistant response 清空当前状态；session start、shutdown 和 reload 清理状态与 timer。
- 每次 response 使用从请求开始到首个 token（包含思考 token）到达的时间计算 TTFT；若无流式首字事件则回退为总耗时；没有开始时间时显示未知值。
- 不提供 settings、命令或持久化状态。

## 紧凑 Footer

Footer 保持两行，第一行右侧显示自动标题进度或 session 名称，第二行右侧优先显示正在运行的 child 数量。
没有有效的 child 状态时，第二行使用首个非空的其他 extension status；自动标题不会在第二行重复显示。
状态变化重新渲染，窄屏按现有两栏布局截断或隐藏右侧，保留左侧模型与上下文信息。
Footer 不再组合任务清单状态，也不解释或恢复历史任务数据。

## 生命周期

Pi host `session_start` -> `pi-status` -> ext-core backend `start`。

Pi host `session_shutdown` / reload -> ext-core lifecycle cleanup -> backend `dispose`。

旧 handler 在 Pi host 保留时，backend 用 session ID 使其对后续 session 无效。
