import type { ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import type { ThemeLike } from "@hheei/pi-ext-core";
import type { BashJobRegistry, BashJobSnapshot } from "./bash-jobs.js";

export const BASH_STATUS_KEY = "pi-bg-bash";
export const BASH_WIDGET_KEY = "pi-bg-bash";

const DEFAULT_WIDGET_TICK_MS = 1_000;
const MAX_WIDGET_JOBS = 6;
const MAX_WIDGET_COMMAND_CHARS = 60;
const LEADING_CD_CHAIN_RE = /^(?:cd\s+(?:"[^"]*"|'[^']*'|[^\s;&|]+)\s*(?:&&|;)\s*)+/u;

/** Display shorthand only; commands and tools still use the full job id. */
export function formatBashId(id: string): string {
	return `#${id.replace(/^bash-/u, "")}`;
}

/** Compact single-line command label for widgets and UI notices; strips noisy leading `cd ... &&`. */
export function compactBashCommand(command: string, maxChars = MAX_WIDGET_COMMAND_CHARS): string {
	const firstLine =
		command
			.split("\n")
			.find((candidate) => candidate.trim() !== "")
			?.replace(/\s+/gu, " ")
			.trim() ?? "";
	if (firstLine === "") return "background command";
	const stripped = firstLine.replace(LEADING_CD_CHAIN_RE, "").trim();
	const display = stripped === "" ? firstLine : stripped;
	return truncateLine(display, maxChars);
}

/** Compact duration label for status widgets and command listings. */
export function formatElapsed(seconds: number): string {
	const whole = Math.max(0, Math.floor(seconds));
	if (whole < 60) return `${String(whole)}s`;
	const minutes = Math.floor(whole / 60);
	const remSeconds = whole % 60;
	if (minutes < 60) return `${String(minutes)}m${String(remSeconds).padStart(2, "0")}s`;
	const hours = Math.floor(minutes / 60);
	const remMinutes = minutes % 60;
	return `${String(hours)}h${String(remMinutes).padStart(2, "0")}m`;
}

function activeJobs(jobs: BashJobRegistry): BashJobSnapshot[] {
	return jobs.list().filter((job) => job.status === "running" || job.status === "stopping");
}

function truncateLine(text: string, maxChars: number): string {
	return text.length <= maxChars ? text : `${text.slice(0, Math.max(0, maxChars - 1))}…`;
}

export function formatBashStatus(jobs: BashJobRegistry, theme?: ThemeLike): string | undefined {
	const running = activeJobs(jobs);
	if (running.length === 0) return undefined;
	const count = `x${running.length}`;
	if (!theme) return `bash ${count}`;
	return `${theme.fg("muted", "bash")} ${theme.fg("accent", count)}`;
}

/**
 * Minimal one-line-per-job widget for RPC hosts (such as Kettu's `ExtensionWidgets` above the
 * editor). Returns `undefined` when no background jobs are active so the host collapses the widget.
 */
export function formatBashWidget(
	jobs: BashJobRegistry,
	now: number = Date.now(),
): string[] | undefined {
	const running = activeJobs(jobs);
	if (running.length === 0) return undefined;
	const lines: string[] = [];
	const shown = running.slice(0, MAX_WIDGET_JOBS);
	for (const job of shown) {
		const elapsed = formatElapsed(Math.round((now - job.startedAt) / 1000));
		const summary = compactBashCommand(job.purpose, MAX_WIDGET_COMMAND_CHARS);
		const prefix =
			job.status === "stopping"
				? `${formatBashId(job.id)} · stopping · ${elapsed}`
				: `${formatBashId(job.id)} · ${elapsed}`;
		lines.push(`${prefix} · ${summary}`);
	}
	const omitted = running.length - shown.length;
	if (omitted > 0) lines.push(`… +${String(omitted)} more`);
	return lines;
}

export interface BashStatusOptions {
	/** Publish an `aboveEditor` plain-text widget alongside `setStatus` (used in RPC mode). */
	readonly enableWidget?: boolean;
	/** Refresh interval while active jobs exist so elapsed times stay current. */
	readonly tickMs?: number;
	readonly now?: () => number;
}

export function createBashStatus(
	ui: Pick<ExtensionUIContext, "setStatus"> & {
		readonly setWidget?: ExtensionUIContext["setWidget"];
		readonly theme?: ThemeLike;
	},
	signal: AbortSignal,
	options: BashStatusOptions = {},
): { refresh(jobs: BashJobRegistry): void; dispose(): void } {
	const enableWidget = options.enableWidget === true && typeof ui.setWidget === "function";
	const tickMs = options.tickMs ?? DEFAULT_WIDGET_TICK_MS;
	const now = options.now ?? Date.now;
	let disposed = false;
	let timer: ReturnType<typeof setInterval> | undefined;
	let lastJobs: BashJobRegistry | undefined;

	const stopTimer = (): void => {
		if (timer === undefined) return;
		clearInterval(timer);
		timer = undefined;
	};

	const paint = (jobs: BashJobRegistry): void => {
		if (disposed) return;
		if (typeof ui.setStatus === "function")
			ui.setStatus(BASH_STATUS_KEY, formatBashStatus(jobs, ui.theme));
		if (!enableWidget) return;
		const lines = formatBashWidget(jobs, now());
		if (lines === undefined) {
			stopTimer();
			ui.setWidget?.(BASH_WIDGET_KEY, undefined);
			return;
		}
		ui.setWidget?.(BASH_WIDGET_KEY, lines, { placement: "aboveEditor" });
		if (timer === undefined && tickMs > 0) {
			timer = setInterval(() => {
				if (lastJobs !== undefined) paint(lastJobs);
			}, tickMs);
			timer.unref?.();
		}
	};

	const dispose = (): void => {
		if (disposed) return;
		disposed = true;
		stopTimer();
		lastJobs = undefined;
		signal.removeEventListener("abort", dispose);
		ui.setStatus?.(BASH_STATUS_KEY, undefined);
		if (enableWidget) ui.setWidget?.(BASH_WIDGET_KEY, undefined);
	};
	if (signal.aborted) dispose();
	else signal.addEventListener("abort", dispose, { once: true });
	return {
		refresh(jobs): void {
			if (disposed) return;
			lastJobs = jobs;
			paint(jobs);
		},
		dispose,
	};
}
