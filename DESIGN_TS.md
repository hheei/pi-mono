# TypeScript

工程与类型设计规则统一见 [AGENTS.md](AGENTS.md#typescript-规范)。编译选项以 [tsconfig.base.json](tsconfig.base.json) 为准，lint 与测试例外以 [biome.json](biome.json) 为准；本文不重复维护配置清单。

只保留几个互操作提醒：

- `exactOptionalPropertyTypes` 区分字段缺省与显式 `undefined`；构造外部 API 参数时，缺省值应省略字段。
- 在文件、JSON、网络等不可信边界验证并收窄数据，业务层复用已有类型、schema 和判别联合。
- `void` 只表明有意丢弃 Promise，不处理 rejection，也不替代取消或资源清理。
- 测试验证行为和不变量；复杂宿主对象按需使用 fixture，不逐项复述无关的上游结构。
