# 未完成计划

这里只保留尚未完成的提案、排查与验收工作；状态是记录时的判断，实施前须重新核对源码与当前规格。
已完成、被取代或取消的记录直接删除，仍约束当前行为的条款保留在所属架构、规格或源码中。
本文不将历史建议升级为新的实施授权。

## 工具与交互

- [Bash capabilities](extension-owned-bash-capabilities.md)：PTY 与 TUI 后续工作。
- [工具自动折叠](pi-ext-tools-auto-collapse.md)：长输出自动折叠提案。
- [请求区段](tool-frame-request-section.md)：工具请求展示草案。
- [渲染验收](pi-ext-ui-rendering-tickets/README.md)：尚未完成的实机验收与刷新路径审计；前序票保留至验收结束。
- [渲染排查](pi-ext-ui-rendering-audit.md)、[委派与统计排查](pi-ext-ui-delegation-usage-status-audit.md)、
  [transcript 高度稳定性](pi-ext-ui-transcript-height-stability.md)：待核对的输入与剩余问题。

## Memory 与 subagents

- [Memory 增强](pi-ext-memory-enhancements.md)：候选功能与当时实现的对照。
- [闲置压缩](pi-ext-memory-idle-compaction.md)：尚待核对的设计计划。
- [Child state LWW](pi-subagents-lww-child-state.md)：待重新评估的提案，不是当前 sqlite 运行时合同。
- [统一 Agents API 验收](../pi-subagents/unified-api-tickets.md)：跨端、恢复与实机回归。
- [仓库待办](../TODO.md)：web-access 移除、subagents 重设计与 settings 原子落盘。
