# @hheei/pi-ext-core

为独立安装的 Pi extension 提供无副作用的共享基础能力：

- session 生命周期、取消与资源清理；
- runtime 内 Service、ExtensionPoint 与后台交付协调；
- Surface、Widget、扩展页面路由和工具展示契约；
- extension settings transport、模型选择与共享工具函数。

本包不是 Pi extension，不声明 `pi.extensions`，无需通过 `pi install` 单独加载。
具体 extension 将其声明为生产依赖，显式调用注册 API 后才创建对应运行时资源。
兼容性要求以本包 `package.json` 的 `peerDependencies` 为准，目前要求 Pi `>=1.5.0`。

## 入口与文档

- [公开入口](src/index.ts)：实际导出的类型与函数；参数、返回值及具体不变量见对应源模块。
- `@hheei/pi-ext-core/errors`：轻量错误辅助函数子路径，供 worker 或子进程使用。
- [架构](../../docs/architecture/pi-ext-core.md)：ownership、runtime 隔离、生命周期、并发和回退。
- [开发约定](../../docs/development/pi-ext-core.md)：如何选用和维护共享能力。

工具、命令、业务状态与执行策略属于具体 extension；ext-core 不导入具体 extension。
