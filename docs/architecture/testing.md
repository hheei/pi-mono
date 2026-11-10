# 测试与验证

日常构建与测试使用 pnpm、Node 和 Vitest；版本以 root manifest 为准。
Vitest 使用 workspace source alias，不要求预先构建 `dist`。`test.sh` 用临时 HOME、TMPDIR 与 pnpm home 隔离用户凭据和本地 Pi 状态。
Bun 仅用于明确需要的 standalone binary、Bun-host smoke 或 child runtime 兼容验证。

## 验证范围

默认按最低足够范围验证，不因任务收尾而自动运行全量检查。

| 变更 | 验证 |
| --- | --- |
| Markdown、配置注释等文档 | 检查差异、链接及必要格式；不跑 TypeScript/test |
| 样式、格式或不影响执行的 TUI 文本 | 改动文件的 Biome；受影响的渲染或快照测试（如有） |
| 单一 package 的实现或测试 | 改动文件的 Biome、受影响测试及该包 build（如有） |
| 共享模块、公共导出、跨包 import、根配置、依赖、脚本或测试基础设施 | 全仓 typecheck 与受影响测试；行为可能传播到全仓时加 `pnpm test` |
| 影响范围无法可靠界定、发布产物/包边界、发布或用户要求完整门禁 | `pnpm run check` |

修改 `test-integration` 用例、其驱动的 CLI/锁/重启路径，或准备发布时，额外执行 `pnpm run test:integration`。
升级验证范围时说明原因；失败先定位，不通过跳过测试、放宽类型或修改无关代码取得通过。

## 命令

从仓库根目录直接执行：

```bash
pnpm run check:changed                       # 检查改动文件
pnpm run check:changed:fix                   # 仅修复改动文件
pnpm run verify:changed                      # 自动选择受影响验证并更新 AST 图谱
pnpm -w exec biome check <changed-files...>  # 手动选择文件
pnpm exec vitest run <test-paths...>
pnpm --filter <package-name> run build
pnpm run typecheck
pnpm test
pnpm run test:integration
pnpm run check                              # Biome + typecheck + 日常测试
```

`pnpm run check:fix` 会修改整个仓库，仅用于明确需要的全局格式迁移；不作为局部检查或完整门禁的替代。

## 测试入口与断言

- `packages/*/test/**/*.test.ts` 由 `pnpm test` 收集；`packages/*/test-integration/**/*.test.ts` 由独立 integration 配置收集，前者不包含后者。
- 日常测试可使用短命本地子进程、SQLite 或文件锁。需要真实 Pi CLI、reload/重启、跨进程锁竞争或进程树清理的较重场景放 integration；按生命周期和成本划分，而非是否调用 `spawn`。
- 测试可观察行为和契约。边界验证覆盖非法数据，生命周期覆盖取消、部分启动失败、晚到结果和清理；具体矩阵按变更风险选择。
- UI 测试通过 `render(width)` 与输入方法验证窄/宽布局、焦点、展开和主题变化。可见交互还需在 Pi 中确认；无法实机验证时明确说明。

## 异步协调与清理

等待可观察信号，不用固定 sleep 猜测就绪：

- 定时器使用 fake timers 并推进到契约边界；测试结束恢复真实 timer。
- 事件和 Promise 直接等待；真实进程用 pid 文件、socket、锁或 IPC 判断就绪，轮询和事件等待均设总时限，失败带诊断。
- 需要“进程已死”“锁已占用”等前提时，使用 fake 或确定的真实条件。保留生产停止宽限期，不靠提高测试超时掩盖无界等待。
- 每个用例清理自己的进程、文件和临时目录；并发 I/O 用例用 `context.onTestFinished()` 绑定资源，避免共享清理数组。关闭 mailbox、释放锁后再删目录。
- SQLite、mailbox 和锁测试可在 Linux `/dev/shm` 使用独立目录以减少 fsync 成本，不可用时回退系统临时目录；需要执行文件或验证磁盘行为时使用系统临时目录。

## 宿主兼容

Node 控制平面的修改仍需保留明确的 Bun-host 兼容覆盖，直到对应产品契约被替代。
仓库维护的 Pi TUI patch 及依赖打包边界见 [开发指南](../development/extension-development.md#依赖与打包)。
