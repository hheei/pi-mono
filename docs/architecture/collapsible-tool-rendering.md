# 工具折叠与复制

共享视觉规则见 [DESIGN.md](../../DESIGN.md)。本文记录工具视图的折叠、复制与状态归属；接口类型以 [tool-view.ts](../../packages/pi-ext-ui/src/tool-view.ts) 为准。

## 折叠状态

执行结果与折叠状态独立，成功、告警和失败均可展开。参数流式生成期间跟随既有折叠状态，不强制展开。

| 当前层级 | 普通点击 | Ctrl+点击 |
| --- | --- | --- |
| 0：收起 | 1 | 2 |
| 1：预览 | 0 | 2 |
| 2：深入检查 | 0 | 0 |

普通工具在收起时保持一行；带子调用的容器可以显示紧凑看板。
Level 1 按 section 的预览上限显示；Level 2 使用更大的有界窗口，仍受 [输出上限](memory-and-performance-optimization.md#展示窗口) 约束，不等于无限全文。
全局展开与局部状态由 ToolView 统一处理，调用方不另存一套折叠状态。

## 标题、导轨与状态

- 收起用 `▸`，展开用 `▾`，正文默认用 `▎` 导轨。输入段与输出段通过导轨颜色和文本语义区分，不添加重复的边框或内部空白行。
- 工具不拦截滚轮，事件交给外层 viewport。
- planning/running 共用 `· ✢ ✳ ✶ ✻ ✽` spinner，相位不因进入执行期重置；颜色分别用 `muted`、`accent`。成功、告警、失败分别用 `✓`、`!`、`✗` 与对应语义 token。
- 参数尚在生成时可显示 `Math.ceil(chars / 4)` 的估算 token 数；它不是 provider usage。
- live 字形按 200ms 刷新，结算后停止计时。普通交互和高频输出的调度分别遵循 [重绘节流](render-throttling.md)。

基础工具展示结果；Bash、Eval 等重输入工具分段展示请求与结果：

```text
▾ ✓ bash · exit 0 · 1.2s                           󰆏
▎ $ pnpm build
▎ Build complete
```

容器有子调用时，顶层不重复显示成功标记；零子调用或脚本自身失败时保留自身状态。
看板子行与工具独立标题使用同一状态、名称、摘要和时长语义，只将 pin 替换为父级导轨。
展开容器时显示请求与结果，收起时显示子调用看板。

## 复制

复制控件默认显示在标题右侧，可由设置隐藏。反馈只在剪贴板写入完成后出现：成功 `✓`，失败 `✗`，默认 1.2 秒后恢复。

| 工具形态 | 点击复制 | Shift+点击复制 |
| --- | --- | --- |
| Bash、Eval、Codemode 等重输入工具 | 请求命令或脚本 | 请求与输出 |
| Read、WebSearch 等基础 I/O 工具 | 结果 | 参数与结果 |

请求按原始字节复制，不 trim 或清洗终端序列；输出部分可剥离展示 ANSI。
provider 拥有请求与输出的边界，UI 不对整段 payload 再次清洗，也不复制 `$` 和导轨。
历史只有摘要而缺少请求时，不将摘要伪装成请求：正文显示 `(request not recorded; summary only)`，复制失败且不写剪贴板。

## 状态与语义归属

- 具体 extension 通过 ext-core `ToolPresentationProvider` 提供 request、copy、summary、domain status 和 children facts。
- 没有 provider 的原生工具由 [native-tools.ts](../../packages/pi-ext-ui/src/native-tools.ts) 统一解释；顶层、嵌套和恢复路径复用同一语义。
- ToolView 拥有布局、折叠、点击热区与复制反馈；renderer 和 nested view 消费事实，不各自按工具名猜测语义。
- [ToolUiRuntime](../../packages/pi-ext-ui/src/runtime.ts) 按 extension 实例持有 tracker、参数索引、重绘回调与显示偏好，渲染器共享该实例。一个 runtime 的重启与清理不影响另一个。
- 背景由各自 surface 的 Box 填充。reset 后恢复当前 surface 的背景，内层背景不扩散到外层 padding；通用背景、分组与设置行为见 [活动分组](pi-ext-ui-tool-groups.md)。

## 验证

[ToolView 测试](../../packages/pi-ext-ui/test/collapsible-tool-frame.test.ts) 验证折叠矩阵、渲染、复制热区与滚轮穿透。
[标题测试](../../packages/pi-ext-ui/test/tool-header.test.ts) 比较独立标题和看板子行。
输出有界、缺失历史请求、取消与 runtime 隔离按所属模块测试；执行范围见 [测试与验证](testing.md)。
