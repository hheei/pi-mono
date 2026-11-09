import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
	persistedReplyFinished,
	readSessionEntries,
	readSessionPage,
} from "../src/pi-harness/session.js";
import { withTempDir } from "./helpers/tmp-dir.js";

function message(role: "user" | "assistant", content: unknown, stopReason = "stop"): unknown {
	return { type: "message", id: `${role}-1`, message: { role, content, stopReason } };
}

async function writeSession(path: string, lines: readonly string[]): Promise<void> {
	await writeFile(path, lines.map((line) => `${line}\n`).join(""));
}

describe("session file reading", () => {
	test("reads entries and skips corrupted lines instead of failing the file", async () => {
		await withTempDir("pi-harness-session-", async (directory) => {
			const path = join(directory, "session.jsonl");
			await writeSession(path, [
				JSON.stringify({ type: "session", id: "s-1" }),
				"",
				"{not json",
				JSON.stringify(message("assistant", "Hi")),
			]);
			expect(await readSessionEntries(path)).toEqual([
				{ type: "session", id: "s-1" },
				message("assistant", "Hi"),
			]);
		});
	});

	test("a missing session file rejects, so the caller can tell it from an empty transcript", async () => {
		await withTempDir("pi-harness-session-", async (directory) => {
			await expect(readSessionEntries(join(directory, "absent.jsonl"))).rejects.toThrow();
			expect(await readSessionPage(join(directory, "absent.jsonl"), 0, 10)).toBeUndefined();
		});
	});

	test("pages past the window it parsed and stops at the end of the file", async () => {
		await withTempDir("pi-harness-session-", async (directory) => {
			const path = join(directory, "session.jsonl");
			await writeSession(path, [
				JSON.stringify({ id: 1 }),
				"{not json",
				JSON.stringify({ id: 2 }),
				JSON.stringify({ id: 3 }),
			]);
			expect(await readSessionPage(path, 0, 2)).toEqual({
				entries: [{ id: 1 }, { id: 2 }],
				nextCursor: 2,
			});
			// The last page has nothing after it, so it names no next cursor.
			expect(await readSessionPage(path, 2, 2)).toEqual({ entries: [{ id: 3 }] });
			// A cursor past the end reads no entries and still answers.
			expect(await readSessionPage(path, 9, 2)).toEqual({ entries: [] });
		});
	});

	test("an empty file has no page", async () => {
		await withTempDir("pi-harness-session-", async (directory) => {
			const path = join(directory, "session.jsonl");
			await writeSession(path, []);
			expect(await readSessionPage(path, 0, 10)).toBeUndefined();
		});
	});
});

describe("finished reply detection", () => {
	test("a trailing completed assistant reply is finished", () => {
		expect(persistedReplyFinished([message("assistant", "done")])).toBe(true);
		expect(persistedReplyFinished([message("assistant", "done", "length")])).toBe(true);
	});

	test("an unanswered prompt or a failed print is not a finished reply", () => {
		expect(persistedReplyFinished([])).toBe(false);
		expect(
			persistedReplyFinished([message("assistant", "done"), message("user", "continue")]),
		).toBe(false);
		for (const stopReason of ["error", "aborted", "pending", "deferred"]) {
			expect(persistedReplyFinished([message("assistant", "partial", stopReason)])).toBe(false);
		}
	});

	test("non-message entries after the reply do not change the answer", () => {
		const entries = [
			message("assistant", "done"),
			{ type: "compaction", summary: "trimmed" },
			"a corrupted line",
		];
		expect(persistedReplyFinished(entries)).toBe(true);
	});
});
