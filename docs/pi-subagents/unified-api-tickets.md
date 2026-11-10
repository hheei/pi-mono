# 统一 Agents API 待验收

目标契约：[统一 API](unified-api-spec.md) 与 [运行时合同](spec.md)。已完成的实施记录已删除。

## AGENTS-08：跨端集成、恢复与实机验收

**Spec**：§8 全部验收。**状态**：[~]（Codex App 已实际使用，专项回归记录继续补齐）。**依赖**：AGENTS-06、07。**实机状态**：用户已在 Codex App 正式运行插件；不再以缺少 Desktop 环境作为阻塞项。

**交付**

- 新格式环境核对 Pi/MCP 输入、身份、状态和输出一致；执行新建→steer→结算→显式重读→stop/恢复。
- 覆盖并行 agent、同轮 revision、取消/断线、/compact、controller 重启、fork ownership、派发前后 crash 与 uncertain；核对无任务重放。
- 真实 Codex Desktop 回归检查卡片、Dashboard、最终输出、继续/停止、主题/宽度/键盘；专项记录实测版本与截图，按实际覆盖范围更新验收状态。
- 同步当前文档与本表状态，按 [持久化合同](spec.md) 核对原地 schema 升级、已有记录保留和 client 重连要求；发布另走授权/完整发布门禁。

**验收**

- 前序全部聚焦检查通过；真实子进程与 Desktop 证据完整，不用 mock 代替实机。
- 默认查询不重复全文，显式输出可读；没有旧名称或隐式迁移/删库。
- shutdown 无遗留等待/连接；身份、已完成结果与不确定副作用可核对。

**验证命令**

- pnpm exec biome check <changed-files...>
- pnpm exec vitest run <affected-test-paths...>
- pnpm --filter @hheei/pi-subagents run build
- pnpm run typecheck
- pnpm run test:integration（涵盖真实启动、锁、关闭与重启路径）
- pnpm run verify:changed（检查受影响范围并更新 AST 图谱）

只有根 Verification policy 的升级条件满足时追加 pnpm test 或 pnpm run check，并说明原因。实机、pack 资产和性能证据单独记录，不以命令退出成功替代观察。

## 尚待补齐

- Codex Desktop 的主题、宽度、键盘、卡片和 Dashboard 专项回归记录。
- 真实模型回合驱动的 Pi smoke，以及真实客户端下的 controller 重启与断线验证。
- 升级后确认客户端连接的是当前 controller，并核对 tools/list；不能以已有旧进程仍可用代替升级验收。
