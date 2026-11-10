# Documentation

This directory records high-level information for users and developers. Detailed implementation and
TypeScript API usage belong in concise comments beside the relevant code.

Start with the section that matches your question, not with the whole tree.

## User Guides

- [Getting started](user/getting-started.md): published installation, local builds, and explicit extension loading.
- [Package catalogue](user/packages.md): current Pi packages and prerequisites.
- Package READMEs under `packages/*/README.md`: installation and compatibility by package.

## Development

- [Working agreements](../AGENTS.md): workflow, document ownership, and release authorization.
- [Architecture and TypeScript](../DESIGN_TS.md): module boundaries, type design, and code smells.
- [Testing and verification](architecture/testing.md): verification scope, commands, and async test conventions.
- [Extension development](development/extension-development.md): local loading, dependency packaging, and release preparation.
- [Local Pi development](development/pi-dev.md): incrementally build and load a fixed local extension set while retaining the default Pi profile.
- [pi-ext-core development](development/pi-ext-core.md): ext-core and consumer-specific development rules.
- [Pi TUI design](../DESIGN.md): required specification for UI and UX work.

## Architecture

Package and lifecycle boundaries:

- [Extension structure](architecture/extension-reference.md): directory responsibilities and optional modules.
- [Tool packages](architecture/tool-packages.md): how the tool extensions split into separate packages.
- [Tool Search ownership](architecture/tool-search.md): which package owns discovery and deferred activation.
- [pi-ext-core](architecture/pi-ext-core.md): ext-core ownership, lifecycle, and concurrency rules; API details live beside the source.
- [Loadout architecture](architecture/pi-loadout.md): tool registration, activation policy, Settings host, and Extension page router boundaries.
- [Background task contracts](architecture/background-tasks.md): `bg_bash_*` / `agents_*` ownership, deferred discovery, and BackgroundDelivery batching.
- [Test runtime](architecture/testing.md): default vs integration entry points and deterministic vs bounded readiness coordination.

Tools and their execution:

- [Bash execution recovery](architecture/bash-execution-recovery.md): session ledger, read-only recovery to `unknown`, branch receipts, and fork isolation.
- [Unified grep architecture](architecture/grep.md): canonical ripgrep match contract, compact rendering, and Output recovery.
- [Search tools](tools/search.md): the unified file and content search surface.
- [File tools](ext-tools/README.md): file tool behaviour and the independent tool packages.
- [Apply Patch result architecture](architecture/apply-patch.md): V4A outcome, jsdiff diagnostics, model recovery, stable diff, and Trace rendering.
- [Python Eval](architecture/eval.md): the interactive kernel and its execution facts ledger.

Rendering and UI:

- [Collapsible tool rendering](architecture/collapsible-tool-rendering.md): collapse states, geometry, copy, and rendering ownership.
- [Continuous activity groups](architecture/pi-ext-ui-tool-groups.md): the implemented three-way grouping, read-only tail row, and cross-block turn timing.
- [File tool rendering and diff](architecture/file-tool-rendering-and-diff.md): standalone and nested presentation of file tools.
- [Render throttling](architecture/render-throttling.md): repaint budget and flush rules.
- [TUI host](architecture/tui.md): the terminal host contract extensions render into.
- [Memory and performance](architecture/memory-and-performance-optimization.md): bounded UI output, capture lifetime, and pending host-level work.

Memory:

- [Observational memory](architecture/ext-memory.md): tiered observations, reflections, and instant compaction.
- [Hindsight MCP](architecture/hindsight-mcp.md): the native MCP integration for long-term memory.

Subagents:

- [Subagent extension architecture](architecture/pi-subagents.md): independent reconnectable child sessions, host workspace targeting, and the sqlite ledger.

Pi internals (reference, not contract):

- [Pi extension APIs](architecture/pi-extension-apis.md): the `@earendil-works/pi-coding-agent` SDK surface, events, session model, and model registry.
- [Pi agent loop](architecture/pi-agent-loop.md): the layered execution pipeline behind a turn.
- [Pi native tools](pi-native-tools.md): installed Pi location, tool lifecycle, TUI rendering, and native grep/find behaviour.

## Specifications

Behaviour that must hold, per package:

- [Standalone mailbox design](mailbox/design.md): independent Node library/CLI, three entry points, blocking receive, read acknowledgements, and staged integration; not a Pi extension and not yet implemented.
- `pi-subagents`:
  - [Runtime contract](pi-subagents/spec.md): identity, ownership, data flow, tools, persistence, mailbox protocol, lifecycle, host contract, failure semantics.
  - [Scope and roadmap](pi-subagents/roadmap.md): user goals, explicit non-goals, definition of done, and implementation order.
  - [Unified Agents API spec](pi-subagents/unified-api-spec.md) with [remaining implementation and acceptance work](pi-subagents/unified-api-tickets.md).
  - [MCP and Codex Desktop UI](pi-subagents/mcp.md): inline task cards, dashboard, delegation receipts, and transport integration.
- [Response telemetry](status/response-telemetry.md): what the status line reports.
- [Settings](settings/README.md): the extension settings surface.
- [Addon](addon/README.md): the extension addon package.
- [Auto title](auto-title/README.md): generated session titles.
- [Dollar skill](dollar-skill/README.md): `$skill` suggestions.
- [pi-optimizer](optimizer/README.md): T2S, Caveman/Ponytail prompts, optional RTK, and the unified settings entry.

## Research

Research records evidence for current code and design. It does not override source, tests, package
READMEs, or specifications.

- [Gemini Responses thinking](research/gemini-responses-thinking.md): medium requests, stream parsing, signature carriers, and cross-provider history conversion.
- [Gemini and OpenAI system messages and caching](research/gemini-system-messages-and-cache.md): instruction-role differences, dynamic tool appending, Gemini caching, and Interactions API limits.
- [Pi Durable](research/pi-durable.md): durable execution substrate, TUI/feature separation, and incremental migration risk.
- [billion-context](research/billion-context.md): long-context context management survey.
- [pi-ext-memory upstream comparison](research/pi-ext-memory-upstream-comparison.md): the amosblomqvist branch's UI/UX and features.
- [Python Eval ledger stability](research/python-eval-ledger-stability.md): whether a narrow execution-facts ledger is viable.
- [Read tool port](research/read-tool-port.md): Pix, Pi 0.84.0, and pi-ext-tools compared.
- [RTK upstream comparison](research/rtk-pix-upstream-comparison.md): Pix and pi-rtk-optimizer compared for bash optimization.
- [Codex conversion rendering](research/codex-conversion-rendering.md): `pi-codex-conversion` rendering and tool result passing.
- [Responsive side panel](research/responsive-side-panel.md): side panel behaviour in Pi 1.2.0.
- [Pix Pretty port](research/pix-pretty-port.md): the port study.
- [Original Pi theme analysis](research/pi-original-theme.md): research used to derive the Pi TUI design.

## Pending Work

- [Repository TODO](TODO.md): remaining redesign and persistence work.
- [Open plans](plans/README.md): incomplete proposals and acceptance work, not a description of current behavior.

Completed or superseded plans, ADRs, and archived implementation records are removed.
Current contracts belong in the owning architecture guide, specification, or source.

## Source Of Truth

Use each source for the question it owns:

- Current implementation and observed behavior: source code and focused tests.
- Shared UI/UX rules: [DESIGN.md](../DESIGN.md); feature behavior belongs in the owning specification.
- Workflow, verification entry points, and release authorization: [AGENTS.md](../AGENTS.md).
- Architecture, ownership, TypeScript, and code smells: [DESIGN_TS.md](../DESIGN_TS.md).
- Module and tool terminology: the owning package's API and specification.
- Installation and compatibility: package manifests and package READMEs.
- Intended boundaries and agreed decisions: current architecture guides and specifications.
- Background evidence: research documents; open plans describe work that is still pending.

When implementation and a required contract disagree, record the discrepancy and
resolve it explicitly. Existing code does not automatically override an agreed specification.
