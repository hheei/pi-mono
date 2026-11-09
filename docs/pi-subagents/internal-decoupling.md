# pi-subagents 内部解耦：保持现有行为

状态：用户已批准实施。范围仅限 pi-subagents；外来 harness 与通用 mailbox 见 [外来 CLI 子代理](foreign-cli-children.md)，本次不实现它们。

## 目标

保持用户看到的工具、结果、交付时机与 UI 不变，把现有 Pi 执行细节、终端呈现、消息传输和入口组装分别归到实际 owner。后续适配可以替换相应实现，而不必复制 manager 的委派与结算逻辑。

## 当前约束

- Pi extension 与 standalone controller 已有两种入口，父端交付分别走 BackgroundDelivery 和 controller 原有路径。
- 现有 mailbox 是 Pi bridge 的 SQLite 请求响应传输，不是未来通用消息箱；同时包含进程锁探测和连接通知。
- manager 既有 revision、receipt、ownership 与交付规则，也直接解释 Pi session、事件和 bridge 响应。
- runtime 负责 Pi 启动与 bridge 就绪，HostAdapter 已负责不同终端的打开、观察和清理。

## 责任与调用方向

```text
Pi extension / standalone controller
            │
      session 组装与生命周期
            │
   manager：委派、receipt、ownership、结算
      ├─ Pi harness：原生控制与运行事实
      ├─ SQLite bridge transport：请求响应与事件
      ├─ TUI provider：终端呈现与观察
      └─ 父端交付：Pi 或 controller
```

这些是内部责任，不要求新增 package，不新增面向未来的通用 runtime 注册表、空 adapter 或配置。只在现有调用方需要的位置定义小而明确的内部契约。

## 并行实施范围

1. **入口与父端交付**：分离 Pi 注册、session 组装、父端报告 pending/spill/dispose；保留 controller 的现有启动和授权检查。终端选择、重绑与开启的组装归到同一实际责任，避免重复接线。不要仅为了缩短文件拆出透传 wrapper。
2. **传输与存在性探测**：把进程锁目录扫描、连接状态观察从 SQLite 消息收发中分离；保留 mailbox 对现有调用方的行为、锁路径与连接通知顺序。Pi runtime 的存在性不是通用 mailbox 的消息语义。
3. **Pi harness 与 manager**：归拢 Pi bridge 操作的响应解析、session 事实读取及原生事件解释，逐步减少 manager 对 Pi 文件和 wire 数据的直接依赖；manager 保留所有结算、revision、receipt、ownership、批次与关闭策略。Pi 启动计划与终端执行的分离按已有调用方落实，不增加无消费者的 TUI 输入能力。

并行 worker 使用不重叠的文件范围；跨范围修改由主 agent 集成，不在共享文件上竞争编辑。

## 不变量与风险

- 不变更工具参数/返回、公共 ownership 导出、MCP Apps、数据库 schema/路径、协议版本、消息格式、轮询频率或超时。
- 不改变 workVersion、compaction controlId、revision 与 receipt 的绑定方式。
- wait:true 与自动交付互斥，报告去重、500ms/10s 批次、spill 和 UI 展示保持原样。
- reload 不终止普通存活 child；owned child 按既有契约清理。先处理 owned 清理，再释放仍需使用的连接。
- 取消、恢复、进程存活、HostPresence、pane fallback、失焦关闭和用户输入竞争保持原行为。
- 最大风险是资源 owner 转移导致重复订阅、过早清理或重复交付；每个订阅、timer、连接和 pending 队列必须只有一个清理 owner。
- manager 自己发起的持久状态转换统一经过 `#update`：写入成功后同步 working 集合并通知订阅者。lease 使用已有 `applyLeaseEdge` reducer 计算记录，不另走绕过通知的 `commitLease`；stop、进程退出和离开会话都遵守这一规则。footer 只订阅状态，不增加 stop 专用刷新或轮询。
- 现有 controller 仍可依赖 Pi SDK；本轮不借解耦删除它的模型/凭据检查，也不宣称 controller 已脱离 Pi host。
- 不改变 Pi child 自动捕获最终输出的契约；不在本轮启用 CLI 显式回报或阻塞收件。

## 验证

各 worker 跑所属文件 Biome 和聚焦测试；集成后跑 pi-subagents build、受影响测试与真实进程/恢复集成用例。若内部共享类型或跨入口契约变更，按仓库策略增加根 typecheck。不默认运行全仓测试。

另行审查入口依赖方向、资源清理顺序、恢复/分叉、外部导出与既有测试调用方。代码变更完成后更新 Graphify；不提交、推送或发布。

## 本轮落地与保留限制

- `parent-channel.ts` 独立拥有父端报告队列、spill、BackgroundDelivery 注册与关闭时的无唤醒 flush。
- `parent-session.ts` 归拢 Pi 模型、thinking 和动态 skill catalog 的读取；controller 从该模块读取 skills，不再从 extension 入口导入 helper。
- `host-presentation.ts` 集中终端选择、列表、重绑和开启；普通启动与恢复目录复用同一个 pane 开启函数。
- `process-presence.ts` 独立拥有锁探测、连接状态和边缘通知；mailbox 仍负责调度扫描，保留现有调用面与时序。
- `pi-harness/` 归拢 bridge 响应解析、Pi session JSONL 读取及原生事件分类；manager 保留所有有状态的委派与结算策略。无调用方的旧文本提取和重复 JSONL 读取 helper 已删除，不保留兼容转发。

这是一轮内部责任整理，不代表已具备可插拔的多 harness 执行器。session 组装仍在 Pi extension 的生命周期内，standalone controller 仍通过 Pi SDK 加载该入口；manager 的请求操作与部分类型仍依赖 Pi bridge。runtime 的启动与就绪逻辑本轮未改变，TUI provider 未新增文本输入或 submit。

后续接入第二种真实 harness 时，再根据实际控制、运行事实和恢复需求定义替换契约；不把本轮移动的函数集合直接包装成通用接口。通用 mailbox 的三种入口、CLI 回报和阻塞收件仍属于后续设计，不在本轮启用。
