import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { type BashJobRegistry, type BashJobSnapshot, isTerminalBashStatus } from "./bash-jobs.js";
import type { BackgroundBashRuntimeState } from "./session-state.js";
import { formatElapsed } from "./status.js";

export const BG_STOP_COMMAND = "bg-stop";

const MAX_COMPLETION_PURPOSE_CHARS = 80;

function activeJobs(jobs: BashJobRegistry): BashJobSnapshot[] {
	return jobs.list().filter((job) => job.status === "running" || job.status === "stopping");
}

function resolveJob(jobs: BashJobRegistry, raw: string): BashJobSnapshot | undefined {
	const direct = jobs.get(raw);
	if (direct !== undefined) return direct;
	const stripped = raw.startsWith("#") ? raw.slice(1) : raw;
	if (stripped === "") return undefined;
	return jobs.get(stripped) ?? jobs.get(`bash-${stripped}`);
}

function formatActiveList(active: readonly BashJobSnapshot[], now: number): string {
	const lines = ["Running background Bash jobs (use /bg-stop <id|all>):"];
	for (const job of active) {
		const elapsed = formatElapsed(Math.max(0, Math.round((now - job.startedAt) / 1000)));
		lines.push(`${job.id} [${job.status}] ${elapsed} · ${job.purpose}`);
	}
	return lines.join("\n");
}

/** Registers the `/bg-stop` slash command for listing and stopping active background Bash jobs. */
export function registerBgBashCommands(pi: ExtensionAPI, state: BackgroundBashRuntimeState): void {
	if (typeof pi.registerCommand !== "function") return;
	pi.registerCommand(BG_STOP_COMMAND, {
		description: "Stop a running background Bash job by ID or 'all' (lists active jobs if omitted)",
		getArgumentCompletions(prefix) {
			const jobs = state.getBashJobs();
			if (jobs === undefined) return null;
			const active = activeJobs(jobs);
			if (active.length === 0) return null;
			const query = prefix.trim().toLowerCase();
			const items = active.map((job) => ({
				value: job.id,
				label: job.id,
				description:
					job.purpose.length > MAX_COMPLETION_PURPOSE_CHARS
						? `${job.purpose.slice(0, MAX_COMPLETION_PURPOSE_CHARS - 1)}…`
						: job.purpose,
			}));
			if (active.length > 1) {
				items.push({
					value: "all",
					label: "all",
					description: `Stop all ${String(active.length)} running jobs`,
				});
			}
			const filtered =
				query === ""
					? items
					: items.filter(
							(item) =>
								item.value.toLowerCase().includes(query) ||
								(item.description?.toLowerCase().includes(query) ?? false),
						);
			return filtered.length > 0 ? filtered : null;
		},
		async handler(args, ctx) {
			const jobs = state.getBashJobs();
			if (jobs === undefined) {
				ctx.ui.notify("Background Bash unavailable outside active session.", "warning");
				return;
			}
			const target = args.trim();
			if (target === "") {
				const active = activeJobs(jobs);
				if (active.length === 0) {
					ctx.ui.notify("No running background Bash jobs.", "info");
					return;
				}
				ctx.ui.notify(formatActiveList(active, Date.now()), "info");
				return;
			}
			if (target.toLowerCase() === "all") {
				const active = activeJobs(jobs);
				if (active.length === 0) {
					ctx.ui.notify("No running background Bash jobs.", "info");
					return;
				}
				for (const job of active) jobs.stop(job.id);
				const settled = await Promise.all(active.map((job) => jobs.waitFor(job.id)));
				const stoppedIds: string[] = [];
				const unknownIds: string[] = [];
				for (const result of settled) {
					if (result === undefined) continue;
					if (result.status === "unknown") unknownIds.push(result.id);
					else stoppedIds.push(result.id);
				}
				if (unknownIds.length > 0) {
					ctx.ui.notify(
						`Stopped ${stoppedIds.length > 0 ? stoppedIds.join(", ") : "none"}; unable to confirm stop of ${unknownIds.join(", ")}.`,
						"warning",
					);
					return;
				}
				ctx.ui.notify(
					`Stopped ${String(stoppedIds.length)} background Bash ${stoppedIds.length === 1 ? "job" : "jobs"}: ${stoppedIds.join(", ")}.`,
					"info",
				);
				return;
			}
			const current = resolveJob(jobs, target);
			if (current === undefined) {
				ctx.ui.notify(`Background Bash job ${target} not found.`, "warning");
				return;
			}
			if (current.status === "unknown") {
				ctx.ui.notify(
					`Job ${current.id} has an unknown outcome; no process was adopted or signalled.`,
					"warning",
				);
				return;
			}
			if (isTerminalBashStatus(current.status)) {
				ctx.ui.notify(`Job ${current.id} already finished (${current.status}).`, "info");
				return;
			}
			jobs.stop(current.id);
			const stopped = await jobs.waitFor(current.id);
			if (stopped === undefined || stopped.status === "unknown") {
				ctx.ui.notify(
					`Unable to confirm stop of ${current.id}. ${stopped?.diagnostic ?? "Process cleanup could not be confirmed; side effects may remain."}`,
					"warning",
				);
				return;
			}
			ctx.ui.notify(`Stopped ${stopped.id}.`, "info");
		},
	});
}
