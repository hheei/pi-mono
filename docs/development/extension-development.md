# Extension 开发

工作流见 [AGENTS.md](../../AGENTS.md)，代码边界见 [DESIGN_TS.md](../../DESIGN_TS.md)，目录职责见 [extension 结构](../architecture/extension-reference.md)。

## 入口与本地加载

Pi 加载 `package.json` 中 `pi.extensions` 声明的入口，通常为 `src/extension.ts` 编译后的文件：

```ts
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function extension(pi: ExtensionAPI) {
	pi.registerCommand("pi-my-extension", {
		description: "Run my extension command",
		handler: async (_args, ctx) => {
			ctx.ui.notify("Loaded", "info");
		},
	});
}
```

从仓库根目录加载一个扩展：

```bash
pnpm install --frozen-lockfile --ignore-scripts
pnpm --filter @hheei/pi-ext-core run build
pnpm --filter @hheei/pi-<name> run build
pi --no-extensions --no-skills -e packages/pi-<name>/dist/extension.js
```

入口和 build 脚本以所属 manifest 为准。仓库固定组合与增量构建见 [pi-dev](pi-dev.md)；验证命令见 [测试与验证](../architecture/testing.md)。

## 依赖与打包

- 内部依赖使用 `workspace:^`，仅在需要收窄兼容范围时显式指定版本。`pnpm pack` 会改写为实际发布版本；`npm pack` 不会，因此打包与发布统一走 pnpm。
- Pi host 提供的包放 `peerDependencies`，范围表示实际最低兼容版本；workspace 的直接 devDependency 提供本地编译版本。只声明源码直接 import 的 Pi 包，root 不重复声明。版本以 manifest 与 lockfile 为准。
- host 提供的 `typebox` 放在 `peerDependencies`，范围为 `"*"`，不打包为运行时依赖。
- 产物验证读取实际 tarball manifest，拒绝未解析的 `workspace:`、`link:`、`file:` 依赖和捆绑的 host runtime。运行资产必须进入 tarball，不能仅在源码树中可用。

`pnpm-workspace.yaml` 中的 TUI patch 修复 slash 补全后的列表重算，并让 full redraw 保留终端 scrollback（不发送 `CSI 3 J`）。
`ScrollView.updateLayout` 的 follow-end 行为保持上游原样。

## 发布准备

各公开 workspace 独立版本化。发布脚本只上传 npm 中不存在的版本；变更过的包需要更新自身版本，未变的包保留版本。root 私有版本和触发发布的 tag 都不是各包版本的统一坐标。

发布前执行完整门禁与预演：

```bash
pnpm run check
pnpm run test:integration
pnpm run publish:dry-run
```

`publish:dry-run` 包含 build、打包验证和发布清单预演。核对目标包、版本、内部依赖范围及 npm 上可解析的依赖后，按 [发布授权规则](../../AGENTS.md#发布) 请求确切外部操作的授权。

发布通过 GitHub Actions 的 `release.yml`，由 tag 或 `workflow_dispatch` 触发；本地直接发布受 npm 2FA/OIDC 限制。publisher 用 `pnpm pack` 生成并验证 tarball，再发布同一份归档。

CI 使用 npm Trusted Publishing（OIDC），需要 `id-token: write`，npm CLI 版本以 workflow 为准。
各公开包的 Trusted Publisher 必须匹配仓库 owner、仓库名和 `release.yml`；若 job 未声明 GitHub environment，npm 端也不加 environment 限制。
CI 成功后即可汇报；npm registry 边缘缓存可能延迟，无需等待本地 `npm view` 同步。
