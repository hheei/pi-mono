# 软件包清单

本页按用途区分独立扩展与共享基础包。包名、扩展入口和发布限制以各包 `package.json` 为准；
公开包仍可能处于开发中，此清单不代表 npm 上已有对应版本。

## 独立扩展

这些包使用 `@hheei` 作用域，各自声明一个 `pi.extensions` 入口。
它们依赖 Pi host 和 `@hheei/pi-ext-core`；额外兼容性要求见对应 README。

| 软件包 | 用途 |
| --- | --- |
| [`pi-ext-tools`](../../packages/pi-ext-tools/README.md) | 文件读取、搜索、edit/write 与前台 Bash |
| [`pi-bg-bash`](../../packages/pi-bg-bash/README.md) | 后台 Bash、账本与通知 |
| [`pi-apply-patch`](../../packages/pi-apply-patch/README.md) | V4A apply_patch |
| [`pi-python-eval`](../../packages/pi-python-eval/README.md) | 持久 Python kernel |
| [`pi-todo`](../../packages/pi-todo/README.md) | 会话任务、提醒与 footer |
| [`pi-settings`](../../packages/pi-settings/README.md) | `/ext-settings` 统一扩展配置界面 |
| [`pi-loadout`](../../packages/pi-loadout/README.md) | `/ext-loadout` 原生资源装配界面（Skills, Extensions, Prompts, Themes, Packages） |
| [`pi-ext-addon`](../../packages/pi-ext-addon/README.md) | Pi host 扩展集合（`$skill-name` 自动补全、Auto Title 自动会话标题、codemode 语法预检等 opt-in 功能） |
| [`pi-optimizer`](../../packages/pi-optimizer/README.md) | 繁转简、Caveman/Ponytail 提示词、可选 RTK 与 `/optimizer` 设置 |
| [`pi-status`](../../packages/pi-status/README.md) | 会话响应遥测展示 |
| [`pi-goal`](../../packages/pi-goal/README.md) | 会话目标、原生自主续跑与可选 ownership 审查 |
| [`pi-ask-user`](../../packages/pi-ask-user/README.md) | 向用户提问、选项选择与批量问题交互 |
| [`pi-subagents`](../../packages/pi-subagents/README.md) | 独立后台与面板 Pi 子代理会话编排，拥有持久化恢复与自动报告 |
| [`pi-ext-memory`](../../packages/pi-ext-memory/README.md) | 基于分层观测与反思的会话记忆与瞬间压缩扩展 |
| [`pi-ext-ui`](../../packages/pi-ext-ui/README.md) | 共享 UI 原语、专用工具视图与活动分组折叠 |
| [`pi-web-access`](../../packages/pi-web-access/README.md) | 网络检索、URL 提取、GitHub 与多格式抓取工具 |

## 共享基础包

`@hheei/pi-ext-core` 提供生命周期、协调与共享 UI 原语，是扩展的生产依赖，
不声明 Pi 扩展入口，不应作为独立功能通过 `pi install` 加载。
维护约定见 [ext-core 开发指南](../development/pi-ext-core.md)。


## 文档分工

- 软件包 README：安装与兼容性。
- `docs/`：跨包使用、架构与贡献规则。
- 源码旁的注释和类型：详细 TypeScript API 与实现契约。
