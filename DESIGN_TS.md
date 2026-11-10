# 架构与 TypeScript

本文定义代码设计基线；编译选项与 lint 规则以 [tsconfig.base.json](tsconfig.base.json) 和 [biome.json](biome.json) 为准。

## 模块与 ownership

- 按真实的安装、状态、生命周期和公共契约划分模块。先打通必要的端到端路径，避免把稳定责任塞进临时适配层；也不为缩短文件而拆文件。
- 一个 `packages/pi-<name>/` 拥有一个功能或内聚功能族，只声明一个 `pi.extensions` 入口。目录示例见 [extension 结构](docs/architecture/extension-reference.md)。
- `@hheei/pi-ext-core` 是无副作用的共享基础包，不导入具体 extension；只有显式注册后才创建 handler、timer、listener 或运行时状态。
- 具体 extension 使用 ext-core 的共享能力。直接依赖另一 extension 时，须有真实的整合或附加功能关系，记录依赖是否必需、缺席回退及生命周期，并保持无循环。可选协作优先通过 ext-core 的运行时契约。
- 工具所属 extension 拥有执行、schema、状态和展示语义；ext-core 传递共享契约，pi-ext-ui 拥有通用呈现。工具清单见 [工具边界](docs/architecture/tool-packages.md)。
- 公共导出只服务真实消费者；使用 package 声明的公开入口，避免 deep import。契约说明不明显的 ownership、错误、取消、清理、并发及恢复行为。
- 事件用于单向通知，不充当共享状态或 RPC。运行时状态默认属于 session；需要持久化时显式定义恢复与迁移。
- 基础提示和工具 schema 保持精简，技能、参考资料与易变元数据按需加载。

## 简化与 code smell

| 信号 | 处理方向 |
| --- | --- |
| 一次性 wrapper、interface、adapter 或配置，只为未来复用 | 先写直接实现；抽象应消除当前重复、固定不变量或隔离真实边界 |
| 临时兼容层、旧命名别名和无消费者 API | 查明调用方、持久化及 resume/fork 后删除；需要兼容时明确契约 |
| 多份 registry、状态镜像或重复基础设施 | 复用已有实现、平台 API 和依赖，让同一事实只有一个 owner |
| 沿途重复 guard、fallback、重试 | 在真实不可信边界验证一次；每个回退都应对应可发生的失败 |
| 为通过编译增加 optional、断言或空值分支 | 修正数据模型；只有产品语义代表缺席时才允许无值 |
| 内部变量逐行补类型、无收益的 helper 或分层 | 保留能解释责任和不变量的类型与边界，让局部实现直接可读 |
| 未测量便添加 cache、queue、worker | 先定位成本，再引入有边界、可清理的优化 |

抽象的尺度以长期总复杂度为准。新增公共 API、跨包责任或持久化超出当前任务时，先说明收益、成本和影响范围，再扩大实现。
不在 `packages/` 内复制外部仓库；必要 vendoring 只保留所需范围并记录上游 URL 与 revision。

## 类型与数据边界

- 保持 strict、`noUncheckedIndexedAccess` 和 `exactOptionalPropertyTypes`，不放宽检查来掩盖错误。
- 先找既有 API、schema、类型与守卫。在文件、JSON、环境变量、网络、第三方输入和 `catch` 等不可信边界收窄 `unknown`，不要传遍业务层或重复验证可信内部数据。
- 导出函数、公共数据和跨包契约使用明确类型；局部变量让 TypeScript 推断。用可辨识联合表达真实变体。
- 不用显式 `any`、`@ts-ignore`、`@ts-nocheck`、`as unknown as T` 或无依据的非空断言绕过检查。互操作断言限定在最窄范围，并就近说明依据；测试 fixture 可在明确不变量下使用非空断言。
- `exactOptionalPropertyTypes` 区分缺省与显式 `undefined`；构造外部参数时，无值字段应省略。
- Promise 要被等待、返回或处理 rejection。`void` 只表明有意不等待，不会处理 rejection。

## 生命周期与持久化

- 异步工作有明确 owner；取消传递 `AbortSignal`，状态可替换时检查 session/revision，避免晚到结果写回旧状态。
- timer、listener、process 和 subscription 随 owner 释放；部分启动失败也执行清理。清理幂等，错误继续传播，不让一个失败阻止其余资源释放。
- UI 使用宿主公开 API，不通过私有成员或 monkey patch 干预滚动。缓存由组件拥有，内容、宽度、主题或展开状态变化时失效。
- 设置采用原子写盘与最后写入胜出，不使用全局文件锁；[JSON settings transport](docs/architecture/pi-ext-core.md#配置与持久化) 的现有差异记录在 [TODO](docs/TODO.md)。
- 后台通知使用 ext-core `BackgroundDelivery`，执行状态仍由各工具拥有，不恢复集中式 `TaskRegistry`。
- editor 工作状态由原生 UI 驱动，不恢复 `mutationLock` 或 `editor-working-status`。

## 术语

| 名称 | 责任 |
| --- | --- |
| Pi host | `@earendil-works/pi-coding-agent`；session、extension runner、editor、terminal 与原生 UI |
| ext-core | `@hheei/pi-ext-core`；生命周期、取消、清理、协作、Surface 与 Widget 基础能力 |
| 具体 extension | 可独立安装的 `packages/pi-<name>/`；功能状态、命令/工具、schema、策略与渲染 |
| Surface / Widget | ext-core 管理的自定义 TUI 生命周期 / editor 邻近组件 |

ownership 使用上述明确名称，避免不带限定词的 “core”。
`herdr` CLI 是旧版独立工作区产品；`hc` 是 herdr-core 的 CLI，后者是 herdr-app 的服务端内核。
两套产品无关，描述 subagent host 时分别使用旧 CLI 的 pane/tab 与新版内核的 terminal 术语。
