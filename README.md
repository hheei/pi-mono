# pi-mono

> ⚠️ **注意：本项目当前处于高度活跃的开发迭代中，架构、公开契约与运行时行为可能随时发生变动，不建议直接在生产环境中安装或使用。**
>
> *Warning: This repository is under active development. APIs, internal contracts, and runtime behaviors are subject to rapid change; direct production use is not recommended at this time.*

Node/pnpm monorepo for [Pi Coding Agent](https://github.com/earendil-works/pi) extensions. Every publishable workspace under `packages/` is maintained under the `@hheei` scope.

---

## 软件包

各扩展独立发布，按需组合。完整列表与职责见 [软件包清单](docs/user/packages.md)，
安装、工具与命令说明见各 package README；版本要求以对应 `package.json` 为准。

## 文档导航 (Documentation)

- **[完整文档索引 (docs/README.md)](./docs/README.md)**：开发指南、用户手册与架构设计全景。
- **[TUI 设计规范 (DESIGN.md)](./DESIGN.md)**：Pi 交互与视觉设计基线（宽度、颜色、视口保护）。
- **[工程与产品规范 (AGENTS.md)](./AGENTS.md)**：仓库约束、发版安全策略与开发工作流。
- **[TypeScript 提醒 (DESIGN_TS.md)](./DESIGN_TS.md)**：类型规范与配置入口，以及少量互操作注意事项。
- **[架构设计参考 (docs/architecture/)](./docs/architecture/)**：
  - [Subagents 多 Agent 架构](./docs/architecture/pi-subagents.md)
  - [后台任务与交付契约 (Background Tasks)](./docs/architecture/background-tasks.md)
  - [统一 Grep 架构](./docs/architecture/grep.md)
  - [Loadout 资源配置架构](./docs/architecture/pi-loadout.md)

---

## 本地安装与开发 (Development)

环境要求：
- Node.js `>= 22.19.0`
- pnpm `>= 12.4.1`
- [Pi Coding Agent](https://github.com/earendil-works/pi) `>= 1.5.0`

### 本地编译与校验

在仓库根目录执行：

```bash
# 安装依赖
pnpm install --frozen-lockfile

# 全仓编译
pnpm run build

# 检查改动文件并运行受影响验证
pnpm run verify:changed

# 完整仓库门禁（发布或需要全量验证时）
pnpm run check

# 预演发布打包验证
pnpm run publish:dry-run
```

### 在 Pi 中加载本地扩展

通过 Pi CLI 的 `--extension` 参数或 `pi install` 加载指定扩展：

```bash
# 加载指定扩展调试
pi --extension ./packages/pi-ext-tools/dist/extension.js

# 或通过软链本地安装至 Pi 全局配置
pi install ./packages/pi-ext-tools
```
