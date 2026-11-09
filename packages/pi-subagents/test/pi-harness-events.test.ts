import { describe, expect, test } from "vitest";
import { readChildEvent } from "../src/pi-harness/events.js";
import { CHILD_INPUT_EVENT, CHILD_LIFECYCLE_EVENT } from "../src/protocol.js";

const identity = {
	type: CHILD_LIFECYCLE_EVENT,
	parentSessionId: "parent-1",
	childId: "child-1",
	runtimeIdentity: "runtime-1",
	kind: "left_session",
	sessionId: "session-1",
} as const;

describe("native Pi events", () => {
	test("only agent_start opens a work version, and every new run stales a waiting reply", () => {
		expect(readChildEvent({ type: "agent_start" })).toMatchObject({
			kind: "native",
			started: true,
			resumesWork: true,
		});
		for (const type of ["turn_start", "auto_retry_start", "auto_retry"]) {
			expect(readChildEvent({ type })).toMatchObject({ started: false, resumesWork: true });
		}
		expect(readChildEvent({ type: "agent_settled" })).toMatchObject({
			started: false,
			resumesWork: false,
			settled: true,
			turnEnded: false,
		});
	});

	test("turn_end and agent_end are the moments the session file has the message", () => {
		expect(readChildEvent({ type: "turn_end" })).toMatchObject({ turnEnded: true, settled: false });
		expect(readChildEvent({ type: "agent_end" })).toMatchObject({
			turnEnded: true,
			settled: false,
		});
	});

	test("an unknown event stays a native event the projection can ignore", () => {
		const reading = readChildEvent({ type: "message_update" });
		expect(reading).toMatchObject({ kind: "native", started: false, resumesWork: false });
	});

	test("a value that is not an object carries nothing", () => {
		for (const value of [undefined, null, "agent_start", 7, []]) {
			expect(readChildEvent(value)).toEqual({
				kind: "ignored",
				started: false,
				resumesWork: false,
			});
		}
	});
});

describe("bridge protocol payloads", () => {
	test("a lifecycle payload is recognised as a notice, not as child state", () => {
		expect(readChildEvent(identity)).toEqual({
			kind: "lifecycle",
			payload: identity,
			started: false,
			resumesWork: false,
		});
	});

	test("a lifecycle payload missing its identity is read as a native event instead", () => {
		const { runtimeIdentity: _identity, ...partial } = identity;
		expect(readChildEvent(partial)).toMatchObject({ kind: "native", started: false });
	});

	test("only an interactive input clears the panel countdown", () => {
		const input = {
			type: CHILD_INPUT_EVENT,
			parentSessionId: "parent-1",
			childId: "child-1",
			runtimeIdentity: "runtime-1",
			source: "interactive",
		};
		expect(readChildEvent(input)).toEqual({
			kind: "input",
			payload: input,
			started: false,
			resumesWork: false,
		});
		expect(readChildEvent({ ...input, source: "extension" })).toMatchObject({
			kind: "input",
			payload: { source: "extension" },
		});
		expect(readChildEvent({ ...input, source: "unknown" })).toMatchObject({ kind: "native" });
	});
});
