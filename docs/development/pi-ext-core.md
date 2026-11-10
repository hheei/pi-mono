# ext-core 开发约定

适用于 ext-core 及其消费者。责任、生命周期与并发规则见 [架构](../architecture/pi-ext-core.md)，
实际 API 见 [公开入口](../../packages/pi-ext-core/src/index.ts) 和对应源模块。
架构与代码设计见 [DESIGN_TS.md](../../DESIGN_TS.md)，验证范围见 [测试与验证](../architecture/testing.md)。

## 能力选用

- session 资源使用 `registerExtensionLifecycle`，将清理注册到 scope 的 resources，并向异步工作传递 signal。
- 单一共享能力使用 `provideService` / `getService`；查询是同步的，provider 缺失时由消费者决定回退或错误提示。
- 一个 owner 消费多个 hook 使用 `registerExtensionHook` / `openExtensionPoint`，处理 `ready` 的 rejection，并在结束时 dispose。
- 设置复用 JSON transport 与 provider registry，字段验证、可信 scope 和应用策略属于具体 extension。
- 后台执行分别属于 pi-bg-bash 的 BashJobs 和 pi-subagents 的 SubagentManager；结果交付使用 BackgroundDelivery。
- 工具直接向 Pi host 注册，由工具 owner 定义激活与展示语义；可选 UI 通过 ToolPresentation 与 renderer 扩展点接入。
- 原生资源配置属于 pi-loadout，设置页面属于 pi-settings；二者的页面内容与策略不进入 ext-core。

## 修改共享能力

Pi 串行处理 session lifecycle，初始化不能等待依赖后续 extension 注册的能力。
Service provider 的释放归 lifecycle cleanup，不能在业务中途替换；扩展点订阅使用所属 scope 的 signal。

## 高频路径与验证

在紧邻代码的注释中记录不明显的 allocation、I/O、dispatch 筛选和引用 ownership。
共享模块测试覆盖 runtime 隔离、重复注册、失败清理、取消与错误传播，具体业务策略由消费者测试。
