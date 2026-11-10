# 内存与输出边界

本文记录当前扩展的展示与捕获边界，以及仍需核对的宿主优化。共享代码设计规则见 [DESIGN_TS.md](../../DESIGN_TS.md)。

## 展示窗口

`ToolView` 按 section 分级展示，具体常量见 [tool-view.ts](../../packages/pi-ext-ui/src/tool-view.ts)：

- Level 0 显示摘要或容器看板。
- Level 1 使用调用方的 `maxLines`，缺省为 9 行。
- Level 2 每个 section 最多 500 行、64 KiB 文本；超出部分带截断提示。该上限是布局保护，不是工具原始结果的存储限制。

完整结果由 Pi session 或工具自己的输出文件保存，UI 不额外建立一套碎片文件存储。输出超限时通过已有恢复入口检查；不得因预览截断将执行结果误报为完整。
UI 临时状态不阻断 `/exit` 或取消。

## 捕获与回收

[ToolExecutionTracker](../../packages/pi-ext-ui/src/tracker.ts) 在 runtime 内记录父子调用。
请求序列化长度不超过 32,768 字符时完整保留；超过时仅记录 `argsTruncated` 与长度，不保存部分请求。
捕获表、参数索引和重绘回调均有容量限制，随所属 runtime 清理。

当前捕获不向 session result 注入 `__piExtUiCapturedCalls`；旧记录的读取行为以 renderer 为准。
状态归属见 [工具折叠](collapsible-tool-rendering.md#状态与语义归属)，高频快照合并见 [重绘节流](render-throttling.md)。

## 记忆压缩

`pi-ext-memory` 复用压缩检查点并支持增量折叠，持久化、分支导出与恢复契约见 [记忆架构](ext-memory.md#压缩检查点与增量折叠)。
这些优化不代表 Pi host 已改为按需加载冷历史，也不保证固定的堆内存或压测数字。

## 待核对的宿主工作

以下是未验收方向，不作为当前行为或实施授权：

- SessionManager 使用行索引按需读取冷历史，沿当前分支的祖先链定位 compaction；需单独验证 fork、导出和恢复。
- QuickJS 的 return、text 和 console 各路径保留 Error 的诊断字段；应先核对当前宿主实现。
- 长会话内存压测，先建立可重复基线，再确定预算。

后续评估从上游实现与当前测试出发，不恢复旧的数值估计、实作步骤或已完成清单。
