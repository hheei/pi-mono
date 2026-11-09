import { isRecord } from "@hheei/pi-ext-core";
import {
	CHILD_INPUT_EVENT,
	CHILD_LIFECYCLE_EVENT,
	type ChildInputPayload,
	type ChildLifecyclePayload,
	isChildInputPayload,
	isChildLifecyclePayload,
} from "../protocol.js";

/**
 * Native Pi event types that begin or resume a turn. A reply already waiting to be reported belongs
 * to the run before them.
 */
const WORK_RESUMING_EVENTS = new Set([
	"agent_start",
	"turn_start",
	"auto_retry_start",
	"auto_retry",
]);

interface Reading {
	/** The child began a new Pi turn, which opens a new work version. */
	readonly started: boolean;
	/** The child moved into a new run, so a waiting reply is stale. */
	readonly resumesWork: boolean;
}

/**
 * One inbound bridge event, interpreted against the Pi protocol before any ledger write. What the
 * parent does about it stays with the parent: this type only says what was said.
 */
export type ChildEventReading =
	| (Reading & { readonly kind: "ignored" })
	| (Reading & { readonly kind: "lifecycle"; readonly payload: ChildLifecyclePayload })
	| (Reading & { readonly kind: "input"; readonly payload: ChildInputPayload })
	| (Reading & {
			readonly kind: "native";
			readonly event: Record<string, unknown>;
			/** A turn ended: the session file now holds the message it produced. */
			readonly turnEnded: boolean;
			/** Everything the child had queued is settled. */
			readonly settled: boolean;
	  });

/**
 * A payload that fails its own schema is not that payload: it continues as a native event, exactly
 * as any other unknown event does.
 */
export function readChildEvent(event: unknown): ChildEventReading {
	if (!isRecord(event)) return { kind: "ignored", started: false, resumesWork: false };
	const reading = {
		started: event.type === "agent_start",
		resumesWork: typeof event.type === "string" && WORK_RESUMING_EVENTS.has(event.type),
	};
	if (event.type === CHILD_LIFECYCLE_EVENT && isChildLifecyclePayload(event)) {
		return { ...reading, kind: "lifecycle", payload: event };
	}
	if (event.type === CHILD_INPUT_EVENT && isChildInputPayload(event)) {
		return { ...reading, kind: "input", payload: event };
	}
	return {
		...reading,
		kind: "native",
		event,
		turnEnded: event.type === "turn_end" || event.type === "agent_end",
		settled: event.type === "agent_settled",
	};
}
