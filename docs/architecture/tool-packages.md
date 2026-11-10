# 工具扩展边界

独立工具包已存在于当前仓库；各包版本与安装入口以 manifests 为准，本文不记录发布状态。

## Ownership

pi-ext-tools 拥有文件读取、grep/find、edit/write 和前台 Bash；pi-bg-bash 拥有后台命令；
pi-apply-patch 拥有 V4A 补丁；pi-python-eval 拥有 Python kernel；pi-todo 拥有会话任务与提醒。
每个具体 extension 独立安装、只有一个 extension 入口，并拥有自身状态和生命周期。
这些工具包通过 ext-core 共享基础能力，不直接依赖彼此或 pi-ext-ui。

Pi host 拥有 codemode 与工具注册、发现和 active 集合。具体 extension 使用原生注册 API，
不引入共享的执行 registry、后台队列或激活状态镜像。

## 生命周期与数据

前台 Bash 的取消、进程清理由 Pi host 本地执行路径负责；后台命令的账本、日志、恢复与通知属于 pi-bg-bash。
恢复不接管旧 PID、不重跑命令，无法确认的终态保留 unknown。见 [后台任务契约](background-tasks.md)
与 [Bash 恢复](bash-execution-recovery.md)。

Python kernel 在 session 结束时清理，变量不跨 session 恢复；Todo 的分支恢复和提醒属于 pi-todo。
apply_patch 的部分成功、取消和发布前冲突检测见 [补丁契约](apply-patch.md)。

工具包拥有参数、结果与展示语义，pi-ext-ui 拥有通用折叠、布局与复制交互。
通过 ext-core 接入可选渲染，未安装 pi-ext-ui 时仍有原生文本回退，完整结果不能因折叠而丢失。

## 搜索政策

前台与后台 Bash 共用 ext-core 的纯搜索命令辨识函数与 binary/filter 规则。
具体 timeout 由各工具包拥有：pi-ext-tools 为 grep/find 设定 20 秒、前台 Bash 搜索设定 25 秒；
pi-bg-bash 独立为后台搜索设定 25 秒。ext-core 不导出 timeout 策略，也不引入工具包之间的直接依赖。

## 验证

具体工具的 schema、取消、错误、恢复与原生 UI 回退由所属 package 验证。
包边界变化需核对运行资产、构建与安装入口、公共导出、跨包消费者和相关集成测试。
