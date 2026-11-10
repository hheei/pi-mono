# ext-core 架构

`@hheei/pi-ext-core` 为独立安装的 Pi extension 提供共享的生命周期、注册、取消、交付协调和 TUI 基础能力。
它不声明 `pi.extensions`，导入时不注册命令、工具、监听器或计时器；具体 extension 显式调用 API 后才创建运行时资源。

本文定义责任与生命周期边界。公开 API 以 [根入口](../../packages/pi-ext-core/src/index.ts) 和对应模块的类型、注释为准，
开发流程见 [ext-core 开发约定](../development/pi-ext-core.md)。

## 责任边界

- **Pi host** 拥有 session、extension runner、原生工具目录、active tool 集合、editor、terminal 和原生 UI。
- **ext-core** 拥有共享注册表、生命周期与清理、Service、ExtensionPoint、BackgroundDelivery、Surface、Widget、
  settings transport 和工具展示契约。
- **具体 extension** 拥有功能状态、工具与命令、schema、激活策略、持久化、内容和渲染语义。
- **pi-settings** 承载扩展设置页面；**pi-loadout** 直接配置 Pi host 原生资源。
- **pi-ext-ui** 消费工具提供的展示语义，拥有通用折叠、布局与复制交互。

ext-core 不拥有通用任务执行器、subagent coordinator、事件 RPC、业务队列、工具激活策略或共享写入锁。
前台 Bash 与搜索政策属于 pi-ext-tools，后台命令属于 pi-bg-bash，可重连 child session 属于 pi-subagents。
一次性模型补全由调用方直接使用 Pi 的 `completeSimple`。

## Runtime identity 与注册

同一 Pi host 中各 extension 的 `ExtensionAPI` facade 不同。[runtime identity](../../packages/pi-ext-core/src/runtime-identity.ts)
对提供可调用 `emit` / `on` 的 events facade 使用稳定的进程级 host identity；其他宿主对象按 events 或 API 对象身份区分。
注册表延迟创建，以该 identity 为 WeakMap key；需要跨模块重复加载共享的注册表使用稳定的全局 symbol。
业务 session state 不因此自动变成进程级状态，具体 extension 必须自己定义恢复与清理边界。

根入口与 `@hheei/pi-ext-core/errors` 子路径是公开入口，不依赖内部文件路径。
新增共享能力必须有实际的中性边界与明确消费者，不为预测需求增加 adapter 或配置。

## 生命周期、取消与错误

[lifecycle.ts](../../packages/pi-ext-core/src/lifecycle.ts) 注册 session start/shutdown，按 extension 包名标识 owner。
同一 owner 的转换串行执行；再次 start 前先清理旧 scope，避免旧 shutdown 关闭新资源。

- start 失败时先中止该 scope 的 signal，再逆序执行已经注册的 cleanup。
- shutdown 先调用可选的 `end(reason)`，再中止 signal，最后清理资源；资源交接由具体 extension 的 end 与 disposer 共同决定。
- cleanup 必须幂等；一个 disposer 失败不阻止剩余清理，错误汇总后传播。
- 异步任务必须处理 rejection，并在写回前检查取消或自身 revision；不能持有失效的 Pi context 继续更新旧 session。

Pi host 拥有 `/reload` 与 handler 移除。ext-core 不另建 generation 协调器，也不提供单个 Service 的热替换后门。

## Service 与 ExtensionPoint

[service.ts](../../packages/pi-ext-core/src/service.ts) 提供 runtime 内单一能力的注册和同步查询。
同名 Service 首个 provider 生效，后续注册返回 `false`；provider 随所属 lifecycle 清理。
查询时 provider 不存在会返回 `undefined`，调用方负责可选能力的回退或错误提示，不等待注册顺序。

[extension-point.ts](../../packages/pi-ext-core/src/extension-point.ts) 支持一个 owner 消费多个 hook。
owner 必须提供 AbortSignal，重复 owner 显式失败；已有与晚注册 hook 都交付给当前 owner。
同一 owner 的回调串行执行，`ready` 表达初始交付的成功或失败，caller 仍须处理该 Promise。
注册与移除不构成事务，不为 callback 失败回滚业务状态。取消后停止新的交付，已开始的异步工作由其 owner 处理。

这些契约通过带类型的命名空间 key 约束消费者；不为可信的进程内 payload 重复增加运行时验证。

## 后台交付

[BackgroundDelivery](../../packages/pi-ext-core/src/background-delivery.ts) 只协调 producer 的交付通道，
不拥有任务 ID、执行状态、取消、容量、pending 内容或持久化。
BashJobs 与 SubagentManager 各自管理执行与交付确认，不建立状态镜像。

同一 microtask 批次中，忙碌父会话通过 steer 接收消息，空闲父会话只由最后一个有效通道请求新回合。
交付不等待其他执行完成；重入时重新检查通道是否仍有效。完整跨包行为见 [后台任务契约](background-tasks.md)。

## 配置与持久化

[JSON settings transport](../../packages/pi-ext-core/src/json-settings.ts) 读写
`<agentDir>/ext_settings.json` 与 `<cwd>/.pi/ext_settings.json`，与 Pi host 的原生 `settings.json` 分离。
plain object 递归合并，project 覆盖 scalar、array、null 或类型不一致的 global 值；
原始两层与来源信息保留给消费者判断可信 scope。

Settings provider 与非 UI 配置共享顶层 group ID 的 collision domain，重复 ID 显式失败。
ext-core 验证 transport 的 JSON 形状；功能字段、授权、project 信任策略和 live/reload 行为由具体 extension 定义。
当前 transport 使用直接 `writeFile` 覆写、最后写入胜出，不提供跨进程文件锁或事务性 read-modify-write。
仓库要求的原子落盘尚未在该模块实现，这是明确的实现差异，见 [待办](../TODO.md)，不能将写入描述为原子替换。

## Surface、Widget 与展示

[Surface](../../packages/pi-ext-core/src/custom-surface.ts) 在同一 runtime 中只允许一个活跃自定义界面，
并发打开抛出 `TuiSurfaceBusyError`。调用方拥有可见内容、非 TUI 回退和结果处理；
资源释放等待 host settlement 与隐藏操作结束，清理错误继续传播。

Extension page router 只拥有页面注册、切换与宿主交互，页面 contributor 保留内容、动作、状态与策略。
Widget 在所属 session 内注册与清理，可由 Surface 暂时挂起。
宽度、颜色和交互基线见 [DESIGN.md](../../DESIGN.md)。

[ToolPresentation](../../packages/pi-ext-core/src/tool-presentation.ts) 是工具 owner 提供的纯数据展示语义，
不携带 Component 或业务执行闭包。未加载 pi-ext-ui 时保留可用的原生文本渲染；
折叠输出仍保留完整结果。工具注册与激活直接使用 Pi host API，不建立第二份 inventory 或 active 集合。

## 验证边界

共享模块测试验证 runtime 隔离、重复注册、初始化失败、取消、晚到结果、清理与错误传播；
具体工具和执行策略由所属 extension 测试。
公开导出或跨包依赖变化需要全仓 typecheck，并运行受影响测试；其余遵循仓库的最低足够验证策略。
