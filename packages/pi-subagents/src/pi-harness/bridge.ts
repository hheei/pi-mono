import { isRecord } from "@hheei/pi-ext-core";
import { BridgeError } from "../protocol.js";
import type { SessionPage } from "./session.js";

/** An accepted prompt or steer: the child names the session file it wrote to. */
export function acknowledgedPath(response: unknown): string {
	if (
		!isRecord(response) ||
		response.accepted !== true ||
		typeof response.path !== "string" ||
		response.path === ""
	) {
		throw new BridgeError("invalid_state", "Child did not confirm its session path");
	}
	return response.path;
}

/** An accepted compaction: the child names the operation this request started or joined. */
export function acknowledgedControl(response: unknown): string {
	if (!isRecord(response) || typeof response.controlId !== "string" || response.controlId === "") {
		throw new BridgeError("invalid_state", "Child did not confirm which compaction it runs");
	}
	return response.controlId;
}

/** The child's own answer about the work it is doing right now. */
export interface ChildWorkState {
	readonly idle: boolean;
	readonly pendingMessages: boolean;
	/** The session path the child reports for itself, when it names one. */
	readonly path?: string;
}

/** A child that answers without naming idle and pending-ness has not answered. */
export function readWorkState(childId: string, response: unknown): ChildWorkState {
	if (
		!isRecord(response) ||
		typeof response.idle !== "boolean" ||
		typeof response.pendingMessages !== "boolean"
	) {
		throw new BridgeError(
			"invalid_state",
			`Child ${childId} did not confirm its current work state`,
		);
	}
	return {
		idle: response.idle,
		pendingMessages: response.pendingMessages,
		...(typeof response.path === "string" && response.path !== "" ? { path: response.path } : {}),
	};
}

/**
 * One `get_entries` answer. An empty first page is not an answer: a child that has not flushed yet
 * looks the same as one with an empty transcript, so the caller falls back to the session file.
 */
export function readEntriesReply(response: unknown, cursor: number): SessionPage | undefined {
	if (!isRecord(response) || !Array.isArray(response.entries)) return undefined;
	if (!(response.entries.length > 0 || cursor > 0)) return undefined;
	return {
		entries: response.entries,
		...(typeof response.nextCursor === "number" ? { nextCursor: response.nextCursor } : {}),
	};
}
