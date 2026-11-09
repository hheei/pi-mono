/**
 * How child reports reach the parent conversation.
 *
 * Busy parents receive a steer into the next model step. Idle parents get one new turn per
 * microtask batch; the shared coordinator makes this channel and the Bash one agree on which
 * message requests it. The held queue, its spill and the teardown live here, so exactly one owner
 * drains what a closing session still owes the transcript.
 */
import type { ExtensionAPI, ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import {
	type BackgroundDelivery,
	DEFAULT_MAX_BYTES,
	errorMessage,
	fitsOutputBudget,
	truncateWithSpill,
} from "@hheei/pi-ext-core";
import { appendSubagentInfo, displaySubagentText } from "./info.js";
import type { ParentChannel, ParentChannelReport } from "./manager.js";

/** Parent channel plus the teardown its owner must call. */
export interface ParentChannelHandle extends ParentChannel {
	/** Unregisters delivery and appends anything still held without waking the parent. */
	dispose(): void;
}

export function createParentChannel(
	pi: Pick<ExtensionAPI, "sendMessage" | "on" | "appendEntry">,
	deps: {
		readonly isIdle: () => boolean;
		readonly ui: Pick<ExtensionUIContext, "notify">;
		readonly delivery: BackgroundDelivery;
		readonly signal?: AbortSignal;
	},
): ParentChannelHandle {
	const held: ParentChannelReport[] = [];
	let disposed = false;

	const flush = (triggerTurn: boolean): void => {
		if (held.length === 0) return;
		const reports = [...held];
		held.length = 0;
		try {
			pi.sendMessage(
				{
					customType: "subagent-report",
					content: reports.map(reportText).join("\n\n"),
					display: false,
					details: { reports },
				},
				{ triggerTurn, deliverAs: "steer" },
			);
		} catch (error) {
			held.unshift(...reports);
			throw error;
		}
		for (const report of reports) {
			try {
				appendSubagentInfo(pi, report);
			} catch (error) {
				// The model already received this batch; an entry failure must not resend it.
				deps.ui.notify(
					displaySubagentText(
						`Could not display subagent report for ${report.childId}: ${errorMessage(error)}`,
					),
					"error",
				);
			}
		}
	};

	const registration = deps.delivery.registerChannel({
		isIdle: deps.isIdle,
		hasPending: () => !deps.signal?.aborted && held.length > 0,
		flush,
	});
	const stopWatching = pi.on("agent_start", () => registration.request());
	const stopSettled = pi.on("agent_settled", () => registration.request());

	return {
		async deliver(report: ParentChannelReport): Promise<void> {
			if (disposed) throw new Error("Parent report channel is disposed");
			// A report that already fits stays on the synchronous path: a batch is flushed in the same
			// microtask, and awaiting a spill that will not happen would delay every ordinary report.
			held.push(
				fitsOutputBudget(report.message, REPORT_LIMITS) ? report : await cappedReport(report),
			);
			registration.request();
		},
		dispose(): void {
			disposed = true;
			registration.dispose();
			stopWatching();
			stopSettled();
			// The session is going away, so the held reports are appended for the record without
			// starting a run in a parent that is being torn down.
			flush(false);
		},
	};
}

function reportText(report: ParentChannelReport): string {
	return `[Subagent ${report.agent} ${report.childId}: ${report.reason}]\n${report.message}`;
}

/**
 * A child's final answer is a result the parent reads, so it obeys the shared budget. It is stored
 * as plain text rather than pointing back at the child's transcript: a transcript is JSONL that must
 * be parsed to find the one message, which costs more than the copy.
 */
const REPORT_LIMITS = { maxBytes: DEFAULT_MAX_BYTES, maxLines: Number.POSITIVE_INFINITY };

async function cappedReport(report: ParentChannelReport): Promise<ParentChannelReport> {
	const spilled = await truncateWithSpill(report.message, `sub-${report.childId}`, REPORT_LIMITS);
	return spilled.truncated ? { ...report, message: spilled.text } : report;
}
