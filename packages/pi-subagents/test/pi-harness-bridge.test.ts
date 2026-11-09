import { describe, expect, test } from "vitest";
import {
	acknowledgedControl,
	acknowledgedPath,
	readEntriesReply,
	readWorkState,
} from "../src/pi-harness/bridge.js";
import { BridgeError } from "../src/protocol.js";

function invalidState(run: () => unknown): string {
	try {
		run();
	} catch (error) {
		expect(error).toBeInstanceOf(BridgeError);
		expect((error as BridgeError).code).toBe("invalid_state");
		return (error as Error).message;
	}
	throw new Error("expected the reply to be refused");
}

describe("input acknowledgement", () => {
	test("names the session path only when the child accepted the input", () => {
		expect(acknowledgedPath({ accepted: true, path: "/sessions/child-1.jsonl" })).toBe(
			"/sessions/child-1.jsonl",
		);
	});

	test.each([
		undefined,
		null,
		"accepted",
		{},
		{ accepted: "true", path: "/sessions/child-1.jsonl" },
		{ accepted: true },
		{ accepted: true, path: "" },
		{ accepted: false, path: "/sessions/child-1.jsonl" },
	])("refuses %j", (reply) => {
		expect(invalidState(() => acknowledgedPath(reply))).toBe(
			"Child did not confirm its session path",
		);
	});

	test("names the compaction only when the child named the operation", () => {
		expect(acknowledgedControl({ accepted: true, controlId: "op-1" })).toBe("op-1");
		for (const reply of [undefined, {}, { accepted: true }, { controlId: "" }, { controlId: 7 }]) {
			expect(invalidState(() => acknowledgedControl(reply))).toBe(
				"Child did not confirm which compaction it runs",
			);
		}
	});
});

describe("work state reply", () => {
	test("carries the child's own answer and the path it names", () => {
		expect(readWorkState("child-1", { idle: true, pendingMessages: false })).toEqual({
			idle: true,
			pendingMessages: false,
		});
		expect(
			readWorkState("child-1", { idle: false, pendingMessages: true, path: "/sessions/1.jsonl" }),
		).toEqual({ idle: false, pendingMessages: true, path: "/sessions/1.jsonl" });
		expect(readWorkState("child-1", { idle: true, pendingMessages: false, path: "" })).toEqual({
			idle: true,
			pendingMessages: false,
		});
	});

	test.each([
		undefined,
		{},
		{ idle: true },
		{ idle: "true", pendingMessages: false },
		{ idle: true, pendingMessages: undefined },
	])("refuses %j with the child in the reason", (reply) => {
		expect(invalidState(() => readWorkState("child-1", reply))).toBe(
			"Child child-1 did not confirm its current work state",
		);
	});
});

describe("entries reply", () => {
	test("reads a page and the cursor it names", () => {
		expect(readEntriesReply({ entries: [{ id: 1 }], nextCursor: 1 }, 0)).toEqual({
			entries: [{ id: 1 }],
			nextCursor: 1,
		});
		expect(readEntriesReply({ entries: [{ id: 3 }] }, 2)).toEqual({ entries: [{ id: 3 }] });
	});

	test("an empty first page is not an answer, but an empty later page is", () => {
		expect(readEntriesReply({ entries: [] }, 0)).toBeUndefined();
		expect(readEntriesReply({ entries: [] }, 5)).toEqual({ entries: [] });
	});

	test.each([-1, Number.NaN])("an empty reply at cursor %s keeps the disk fallback", (cursor) => {
		expect(readEntriesReply({ entries: [] }, cursor)).toBeUndefined();
		expect(readEntriesReply({ entries: [{ id: 1 }] }, cursor)).toEqual({
			entries: [{ id: 1 }],
		});
	});

	test.each([undefined, {}, { entries: "none" }, { entries: null }])("refuses %j", (reply) => {
		expect(readEntriesReply(reply, 3)).toBeUndefined();
	});
});
