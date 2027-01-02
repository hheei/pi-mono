import { rmSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { BashJobRegistry } from "../src/bash-jobs.js";
import { BashExecutionLedger } from "../src/bash-ledger.js";
import { DEFAULT_BASH_SETTINGS } from "../src/bash-settings.js";
import { BG_STOP_COMMAND, registerBgBashCommands } from "../src/commands.js";
import piBgBashExtension from "../src/extension.js";
import type { BackgroundBashRuntimeState } from "../src/session-state.js";
import {
	BASH_STATUS_KEY,
	BASH_WIDGET_KEY,
	compactBashCommand,
	createBashStatus,
	formatBashWidget,
	formatElapsed,
} from "../src/status.js";
import { ledgerTemporaryDirectory } from "./fixtures/ledger-directory.js";
import { emitExit, type MockChild, mockChild } from "./fixtures/mock-child.js";
import { REGISTRY_TIMERS } from "./fixtures/registry-timers.js";

const mocked = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock("node:child_process", () => ({ spawn: mocked.spawn }));

interface CapturedCommand {
	readonly description?: string;
	readonly getArgumentCompletions?: (
		prefix: string,
	) => Array<{ value: string; label: string; description?: string }> | null;
	readonly handler: (args: string, ctx: ExtensionContext) => Promise<void>;
}

const registries: BashJobRegistry[] = [];
const dirs: string[] = [];

beforeEach(() => {
	vi.useFakeTimers({ toFake: [...REGISTRY_TIMERS] });
});

afterEach(async () => {
	mocked.spawn.mockReset();
	try {
		for (const registry of registries.splice(0)) {
			const disposal = registry.dispose();
			await vi.advanceTimersByTimeAsync(2_000);
			await disposal;
		}
	} finally {
		vi.useRealTimers();
	}
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function spawnJob(
	jobs: BashJobRegistry,
	command: string,
	options: { logPath?: string } = {},
): { child: MockChild; id: string } {
	const child = mockChild();
	mocked.spawn.mockReturnValueOnce(child);
	const job = jobs.start({
		command,
		cwd: process.cwd(),
		background: true,
		...(options.logPath === undefined ? {} : { resolveLogPath: () => options.logPath! }),
	});
	return { child, id: job.id };
}

function commandHarness(jobs?: BashJobRegistry) {
	const commands = new Map<string, CapturedCommand>();
	const notices: Array<{ message: string; level: string | undefined }> = [];
	const pi = {
		registerCommand(name: string, options: CapturedCommand) {
			commands.set(name, options);
		},
	} as unknown as ExtensionAPI;
	const state: BackgroundBashRuntimeState = {
		getSettings: () => DEFAULT_BASH_SETTINGS,
		getBashJobs: () => jobs,
	};
	registerBgBashCommands(pi, state);
	const ctx = {
		ui: {
			notify(message: string, level?: string) {
				notices.push({ message, level });
			},
		},
	} as unknown as ExtensionContext;
	const command = commands.get(BG_STOP_COMMAND);
	if (command === undefined) throw new Error(`Expected /${BG_STOP_COMMAND} to be registered`);
	return { command, notices, ctx };
}

test("formatElapsed renders seconds, minutes and hours compactly", () => {
	expect(formatElapsed(-3)).toBe("0s");
	expect(formatElapsed(0)).toBe("0s");
	expect(formatElapsed(59)).toBe("59s");
	expect(formatElapsed(60)).toBe("1m00s");
	expect(formatElapsed(65)).toBe("1m05s");
	expect(formatElapsed(3600)).toBe("1h00m");
	expect(formatElapsed(8100)).toBe("2h15m");
});

test("formatBashWidget renders minimal one-line-per-job summaries without log paths and caps dense lists", () => {
	const jobs = new BashJobRegistry();
	registries.push(jobs);
	expect(formatBashWidget(jobs)).toBeUndefined();

	const logDir = ledgerTemporaryDirectory("pi-widget-");
	dirs.push(logDir);
	const logPath = join(logDir, "run.log");
	const first = spawnJob(jobs, "cd /some/deep/project && pytest -q", { logPath });
	const lines = formatBashWidget(jobs, Date.now() + 65_000);
	expect(lines).toEqual([`#${first.id.replace(/^bash-/u, "")} · 1m05s · pytest -q`]);
	expect(compactBashCommand("cd /a/b && cd /c && python3 run.py")).toBe("python3 run.py");
	expect(compactBashCommand("cd /only/dir")).toBe("cd /only/dir");

	jobs.stop(first.id);
	expect(formatBashWidget(jobs, Date.now() + 65_000)).toEqual([
		`#${first.id.replace(/^bash-/u, "")} · stopping · 1m05s · pytest -q`,
	]);

	// Exceeding the 6-job cap summarizes the tail cleanly.
	for (let index = 0; index < 7; index++) spawnJob(jobs, `job-${index}`, { logPath });
	const dense = formatBashWidget(jobs, Date.now());
	expect(dense).toHaveLength(7);
	expect(dense?.some((line) => line.includes("log:"))).toBe(false);
	expect(dense?.at(-1)).toBe("… +2 more");
});

test("createBashStatus publishes aboveEditor widget on tick in RPC mode and clears cleanly", () => {
	const jobs = new BashJobRegistry();
	registries.push(jobs);
	const controller = new AbortController();
	const setStatus = vi.fn();
	const setWidget = vi.fn();
	let now = Date.now();
	const status = createBashStatus({ setStatus, setWidget }, controller.signal, {
		enableWidget: true,
		tickMs: 1_000,
		now: () => now,
	});

	status.refresh(jobs);
	expect(setStatus).toHaveBeenLastCalledWith(BASH_STATUS_KEY, undefined);
	expect(setWidget).toHaveBeenLastCalledWith(BASH_WIDGET_KEY, undefined);
	expect(vi.getTimerCount()).toBe(0);

	const { child } = spawnJob(jobs, "sleep 30");
	status.refresh(jobs);
	expect(setStatus).toHaveBeenLastCalledWith(BASH_STATUS_KEY, "bash x1");
	expect(setWidget).toHaveBeenLastCalledWith(
		BASH_WIDGET_KEY,
		[expect.stringContaining("· 0s · sleep 30")],
		{ placement: "aboveEditor" },
	);

	now += 5_000;
	vi.advanceTimersByTime(1_000);
	expect(setWidget).toHaveBeenLastCalledWith(
		BASH_WIDGET_KEY,
		[expect.stringContaining("· 5s · sleep 30")],
		{ placement: "aboveEditor" },
	);

	emitExit(child, 0);
	status.refresh(jobs);
	expect(setWidget).toHaveBeenLastCalledWith(BASH_WIDGET_KEY, undefined);
	expect(vi.getTimerCount()).toBe(0);

	status.dispose();
	expect(setStatus).toHaveBeenLastCalledWith(BASH_STATUS_KEY, undefined);
	expect(setWidget).toHaveBeenLastCalledWith(BASH_WIDGET_KEY, undefined);
});

test("createBashStatus leaves setWidget untouched when enableWidget is false", () => {
	const jobs = new BashJobRegistry();
	registries.push(jobs);
	const controller = new AbortController();
	const setStatus = vi.fn();
	const setWidget = vi.fn();
	const status = createBashStatus({ setStatus, setWidget }, controller.signal, {
		enableWidget: false,
	});
	spawnJob(jobs, "sleep 30");
	status.refresh(jobs);
	expect(setStatus).toHaveBeenLastCalledWith(BASH_STATUS_KEY, "bash x1");
	expect(setWidget).not.toHaveBeenCalled();
	status.dispose();
	expect(setWidget).not.toHaveBeenCalled();
});

test("/bg-stop lists active jobs, autocompletes, stops by shorthand or all, and handles edge cases", async () => {
	const jobs = new BashJobRegistry();
	registries.push(jobs);
	const { command, notices, ctx } = commandHarness(jobs);

	// Empty when nothing runs.
	expect(command.getArgumentCompletions?.("")).toBeNull();
	await command.handler("", ctx);
	expect(notices.at(-1)).toEqual({ message: "No running background Bash jobs.", level: "info" });

	const first = spawnJob(jobs, "npm test");
	const second = spawnJob(jobs, "vite dev");
	const completions = command.getArgumentCompletions?.("") ?? [];
	expect(completions.map((item) => item.value)).toEqual([first.id, second.id, "all"]);
	expect(command.getArgumentCompletions?.("vite")?.map((item) => item.value)).toEqual([second.id]);

	// Empty args lists running jobs instead of stopping unexpectedly.
	await command.handler("", ctx);
	expect(notices.at(-1)?.message).toContain(first.id);
	expect(notices.at(-1)?.message).toContain(second.id);

	// Shorthand `#<hex>` stops a specific job and waits for exit.
	const shortHash = `#${first.id.replace(/^bash-/u, "")}`;
	const stoppingOne = command.handler(shortHash, ctx);
	await vi.advanceTimersByTimeAsync(0);
	expect(jobs.get(first.id)?.status).toBe("stopping");
	emitExit(first.child, null, "SIGTERM");
	await stoppingOne;
	expect(notices.at(-1)).toEqual({ message: `Stopped ${first.id}.`, level: "info" });

	// Stopping an already-finished job reports info.
	await command.handler(first.id, ctx);
	expect(notices.at(-1)).toEqual({
		message: `Job ${first.id} already finished (cancelled).`,
		level: "info",
	});

	// Unknown ID warns.
	await command.handler("nope", ctx);
	expect(notices.at(-1)).toEqual({
		message: "Background Bash job nope not found.",
		level: "warning",
	});

	// `all` stops remaining running jobs.
	const stoppingAll = command.handler("all", ctx);
	await vi.advanceTimersByTimeAsync(0);
	emitExit(second.child, null, "SIGTERM");
	await stoppingAll;
	expect(notices.at(-1)).toEqual({
		message: `Stopped 1 background Bash job: ${second.id}.`,
		level: "info",
	});
});

test("/bg-stop refuses unknown historical outcomes and unavailable sessions", async () => {
	const outside = commandHarness(undefined);
	await outside.command.handler("all", outside.ctx);
	expect(outside.notices.at(-1)).toEqual({
		message: "Background Bash unavailable outside active session.",
		level: "warning",
	});

	const dir = ledgerTemporaryDirectory("pi-cmd-unknown-");
	dirs.push(dir);
	const ledger = new BashExecutionLedger(join(dir, "bash.sqlite"));
	ledger.save(
		{
			id: "bash-old123",
			command: "deploy",
			purpose: "deploy",
			cwd: dir,
			status: "running",
			exitCode: null,
			startedAt: Date.now(),
			timedOut: false,
			output: "",
			truncated: false,
		},
		false,
	);
	const jobs = new BashJobRegistry(undefined, { ledger, onError: () => undefined });
	registries.push(jobs);
	const current = commandHarness(jobs);
	await current.command.handler("old123", current.ctx);
	expect(current.notices.at(-1)).toEqual({
		message: "Job bash-old123 has an unknown outcome; no process was adopted or signalled.",
		level: "warning",
	});
});

test("piBgBashExtension registers the /bg-stop slash command", () => {
	const registered: string[] = [];
	const pi = {
		events: {},
		on: () => () => undefined,
		registerTool: () => undefined,
		registerCommand: (name: string) => {
			registered.push(name);
		},
		registerEntryRenderer: () => undefined,
		getActiveTools: () => [],
		setActiveTools: () => undefined,
	} as unknown as ExtensionAPI;
	piBgBashExtension(pi);
	expect(registered).toContain(BG_STOP_COMMAND);
});
