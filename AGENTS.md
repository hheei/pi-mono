# 工作约定

- 保留与任务无关的用户修改；按内聚范围提交。提交前检查敏感信息：公开仓库不得包含本机路径、用户名、内网主机名或凭据，示例使用相对路径或通用假值。
- 新建 worktree 放在 `.scratch/`。
- 修改 TypeScript 前读 [DESIGN_TS.md](DESIGN_TS.md)；UI/TUI 变更读 [DESIGN.md](DESIGN.md)，共享行为契约变化时同步更新。
- 重要功能、公共契约、架构、持久化或生命周期变更，先检查调用方与上游实现，在所属文档写清目标、边界和取舍并达成一致，再实现。小型修复与局部重构直接完成。
- 高层设计使用简体中文。`docs/` 记录跨模块契约，API 细节放源码旁，package README 记录安装与兼容性；未完成提案放 `docs/plans/`，完成或取消后删除，仍有效的契约归入所属文档。
- 汇报改了什么、风险和实际执行的验证命令及结果；未运行的检查明确说明。

## 开发与验证

在仓库根目录直接使用 `pnpm`。默认运行 `pnpm run verify:changed`；仅文档改动检查链接与差异即可。
验证升级条件、聚焦命令及集成测试范围统一见 [测试与验证](docs/architecture/testing.md)。
新 extension 的结构与本地加载见 [开发指南](docs/development/extension-development.md)。

## 发布

外部 push、tag、publish 或 release 必须获得针对确切操作的明确授权。
发布前通过完整门禁、dry-run 并报告 package、版本和依赖范围；流程见 [发布准备](docs/development/extension-development.md#发布准备)。
发布失败即停止并报告证据；以实际 CI/CD 发布结果确认成功，不能仅凭 push 或命令退出成功判断。

## Graphify

- `/graphify` 先使用 Graphify skill。已有 `graphify-out/graph.json` 时，代码库问题先用 `graphify query`，关系用 `path`，概念用 `explain`；广泛导航优先查 `wiki/index.md`，上下文不足再读 `GRAPH_REPORT.md`。
- hook 产生的未提交图谱不妨碍查询；仅排查图谱错误或用户要求跳过时例外。
- 代码修改后运行 `pnpm run verify:changed` 或 `graphify update .` 更新 AST；不触发付费语义提取。
- 语义提取的标签、描述、关系与社区名称统一使用英文。
