# 终端 UI/UX

本文只记录跨功能共享的 UI/TUI 行为。具体尺寸、字段、快捷键与工具格式见所属功能规格；架构和实现规则见 [DESIGN_TS.md](DESIGN_TS.md)。

## 视觉与主题

- 内容优先，保持安静、紧凑、终端原生的呈现；优先使用留白、对齐和现有 Pi 组件。
- 使用现有语义 token，不硬编码颜色，不添加装饰性卡片、阴影或渐变。
- 焦点与状态分开表达；选中、禁用、继承、错误等状态同时使用文字、字形或位置，不只靠颜色。
- 每个组件统一拥有自己的 frame、背景、padding、裁剪与滚动；组合时避免重复边框和留白。

### 语义配色表

| 内容 | token / 样式 |
| --- | --- |
| 正文、组标题、分类标签 | `text`；当前分类用 `accent` 并保留展开字形 |
| 当前焦点、选中行 | `accent`、`selectedBg`；列表用 `→` 并为未选中行保留同宽槽位 |
| 次要说明、计数、耗时 | `muted` / `dim`，不代表失败 |
| 分隔线、分组 rail | `borderMuted`；工具 rail 使用所属 frame 的 token |
| 成功、警告、错误 | `success` / `warning` / `error`，配合文字或状态字形 |
| thinking | `thinkingText` + italic |
| notice | 普通正文用 `text`；警告和错误保留 `Warning: ` / `Error: ` 前缀 |
| 工具名、摘要、输出 | `toolTitle` + bold；普通摘要用 `dim`，输出用 `toolOutput` 或语法高亮 |
| read 路径与行范围 | 路径用 `accent`，行范围用 `warning`；支持时保留文件链接 |
| 消息、工具背景、Markdown、diff | 复用 Pi 的 `userMessage*`、`customMessage*`、`tool*Bg`、`md*`、`toolDiff*` |

## 布局与输入

- 以终端单元格宽度布局，正确处理 ANSI 和 Unicode。正文折行，紧凑元数据和路径安全截断，保留有用的路径后缀。
- 渲染返回数组中的每个元素必须恰好是一行，不能内嵌 `\n` 或 `\r`；多行内容先拆行，再逐行适配宽度。
- 每行都必须适配可用宽度；单个字段不能挤坏相邻列。保持选择槽位、缩进和列位置稳定。
- 固定区域在内部裁剪或滚动；空间不足时先隐藏低优先级元数据，保留内容、焦点与必要动作。
- 窄屏与宽屏使用同一交互模型；宽屏可并排，窄屏可堆叠，避免不必要的横向滚动。
- 一个 surface 保持一个主要焦点。子组件先处理按键，`Esc` 从编辑或临时交互向外逐层退出。
- overlay 与 Pi 原生 editor/prompt 不争夺焦点；关闭或取消后清理 surface，保留可用编辑区高度。
- 非显而易见的快捷键就近提示，并读取宿主实际绑定；使用一致的 `↕`、`↔`、`↵`、`⎋`、`␣`、`⇥` 标记。

## 内容与展示边界

- 重要的读取、命令与编辑过程可检查；敏感、特权、昂贵或需要复杂配置的能力显式 opt-in。
- 未加载 pi-ext-ui 时仍保留原生可读展示。折叠和截断仅影响预览，完整参数、结果与错误仍可检查；超出预览范围时给出恢复入口。
- 展示只使用真实执行事实，不从模型正文推断成功、统计或历史时长；后续失败不能抹去已有部分输出。
- request 与 result 各展示一次；组件组合和嵌套调用不重复添加标题、rail 或 footer。
- 状态显示在原生 status/footer；临时界面关闭后恢复 editor 与原有焦点。

## 重绘与滚动

- 可见状态变化后请求重绘；交互和离散更新直接交给 Pi 的原生帧合并。
- 高频输出合并刷新，交互保持及时，结束时保留最后一帧；调度契约见[重绘节流](docs/architecture/render-throttling.md)。
- regular 模式重绘不得清除终端 scrollback（`CSI 3 J`）。Pi 无法读取或控制终端历史滚动位置；阅读保护只用于 Pi 拥有 viewport 的 fullscreen 模式。

## 按需查阅

- [折叠渲染](docs/architecture/collapsible-tool-rendering.md)：折叠、复制与交互边界。
- [活动分组](docs/architecture/pi-ext-ui-tool-groups.md)：工具、thinking、notice 的连续分组与背景。
- [文件工具与 diff](docs/architecture/file-tool-rendering-and-diff.md)：独立、嵌套及历史结果展示。
- [pi-ext-ui](packages/pi-ext-ui/README.md)：工具呈现与文件链接行为。
- [状态栏](docs/status/response-telemetry.md)：两行 Footer、扩展状态优先级与响应遥测。
- [功能规格索引](docs/README.md)：各 extension 的状态、命令与界面契约。
