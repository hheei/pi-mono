# Extension 结构

架构、依赖与公共 API 的规则统一见 [DESIGN_TS.md](../../DESIGN_TS.md)。本文只说明目录职责，示例不要求每个包创建所有文件。

```text
packages/pi-<name>/
  package.json
  README.md
  src/
    extension.ts      Pi 组合入口：注册能力并连接生命周期
    index.ts          对消费者公开的导出（如需要）
    features/         同一功能族的独立模块（如需要）
    model.ts          领域状态与纯转换（如需要）
    storage.ts        持久化边界（如需要）
    ui/               功能拥有的呈现（如需要）
  test/               对应功能与契约测试
  test-integration/   CLI、重启等较重的真实进程用例（如需要）
```

`extension.ts` 负责装配，持久化解析、渲染算法和业务状态放在实际拥有它们的模块中。
小功能可以将生命周期和模型放在一起；目录随责任增长，不预建空层。

ext-core 不声明 Pi extension 入口。它的现有能力、注册语义与生命周期见 [ext-core 架构](pi-ext-core.md)。

创建、构建与本地加载见 [开发指南](../development/extension-development.md)，验证范围见 [测试与验证](testing.md)。
