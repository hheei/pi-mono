import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test } from "vitest";
import { holdProcessLock, processLockPath } from "../src/process-lock.js";
import { createProcessPresence, type ProcessPresence } from "../src/process-presence.js";
import { withTempDir } from "./helpers/tmp-dir.js";

const PARENT = "parent-1";
const CHILD = "agent-1";

interface Harness {
	readonly presence: ProcessPresence;
	readonly edges: string[];
	readonly diagnose: string[];
	readonly lockPath: string;
	readonly locksDir: string;
	stopRecording(): void;
}

function harness(directory: string): Harness {
	const filePath = join(directory, "state.sqlite");
	const lockPath = processLockPath(filePath, PARENT, CHILD);
	if (lockPath === undefined) throw new Error("lock path");
	const edges: string[] = [];
	const diagnose: string[] = [];
	const presence = createProcessPresence({
		filePath,
		parentSessionId: PARENT,
		pollMs: 5,
		diagnose: (message) => diagnose.push(message),
	});
	const stopRecording = presence.onConnectionChange((childId, connected) =>
		edges.push(`${childId}:${connected}`),
	);
	return { presence, edges, diagnose, lockPath, locksDir: dirname(lockPath), stopRecording };
}

test("follows a child's process lock through disconnect and reconnect", async () => {
	await withTempDir("pi-subagents-presence-", async (directory) => {
		const { presence, edges, lockPath } = harness(directory);
		presence.observe();
		expect(edges).toEqual([]);
		expect(presence.isConnected(CHILD)).toBe(false);

		let held = holdProcessLock(lockPath);
		presence.observe();
		// A second scan of the same state is not a second edge.
		presence.observe();
		expect(edges).toEqual([`${CHILD}:true`]);
		expect(presence.isConnected(CHILD)).toBe(true);

		// A disconnect cannot free a lock the child still holds.
		presence.disconnect(CHILD);
		expect(edges).toEqual([`${CHILD}:true`]);
		expect(presence.isConnected(CHILD)).toBe(true);

		held.release();
		presence.disconnect(CHILD);
		expect(edges).toEqual([`${CHILD}:true`, `${CHILD}:false`]);
		expect(presence.isConnected(CHILD)).toBe(false);

		held = holdProcessLock(lockPath);
		presence.observe();
		expect(edges).toEqual([`${CHILD}:true`, `${CHILD}:false`, `${CHILD}:true`]);
		held.release();
	});
});

test("a lock the probe cannot read keeps the child's last known state", async () => {
	await withTempDir("pi-subagents-presence-", async (directory) => {
		const { presence, edges, diagnose, lockPath } = harness(directory);
		const held = holdProcessLock(lockPath);
		presence.observe();
		expect(edges).toEqual([`${CHILD}:true`]);
		held.release();
		// A directory is not a SQLite database: the probe throws instead of answering.
		rmSync(lockPath, { force: true });
		mkdirSync(lockPath);

		presence.observe();
		expect(edges).toEqual([`${CHILD}:true`]);
		expect(diagnose).toHaveLength(1);
		expect(diagnose[0]).toContain(`could not probe the process lock for ${CHILD}: `);
		// Only a free lock is evidence of absence.
		expect(presence.isConnected(CHILD)).toBe(true);

		rmSync(lockPath, { recursive: true, force: true });
		presence.observe();
		expect(edges).toEqual([`${CHILD}:true`, `${CHILD}:false`]);
	});
});

test("an unreadable lock directory freezes state instead of dropping children", async () => {
	await withTempDir("pi-subagents-presence-", async (directory) => {
		const { presence, edges, diagnose, lockPath, locksDir } = harness(directory);
		const held = holdProcessLock(lockPath);
		presence.observe();
		expect(edges).toEqual([`${CHILD}:true`]);
		held.release();

		rmSync(locksDir, { recursive: true, force: true });
		writeFileSync(locksDir, "");
		presence.observe();
		expect(diagnose).toHaveLength(1);
		expect(diagnose[0]).toContain("could not read process locks: ");
		expect(edges).toEqual([`${CHILD}:true`]);

		rmSync(locksDir);
		mkdirSync(locksDir);
		presence.observe();
		expect(edges).toEqual([`${CHILD}:true`, `${CHILD}:false`]);
	});
});

test("one scan reports a new child before the one that went away", async () => {
	await withTempDir("pi-subagents-presence-", async (directory) => {
		const { presence, edges, lockPath } = harness(directory);
		const first = holdProcessLock(lockPath);
		presence.observe();
		const otherPath = processLockPath(join(directory, "state.sqlite"), PARENT, "agent-2");
		if (otherPath === undefined) throw new Error("lock path");
		const second = holdProcessLock(otherPath);
		first.release();

		presence.observe();
		expect(edges).toEqual([`${CHILD}:true`, "agent-2:true", `${CHILD}:false`]);
		second.release();
	});
});

test("a throwing subscriber does not mute the others, and unsubscribing stops its edges", async () => {
	await withTempDir("pi-subagents-presence-", async (directory) => {
		const { presence, edges, diagnose, lockPath, stopRecording } = harness(directory);
		presence.onConnectionChange(() => {
			throw new Error("boom");
		});
		const held = holdProcessLock(lockPath);
		presence.observe();
		expect(edges).toEqual([`${CHILD}:true`]);
		expect(diagnose).toEqual(["connection listener failed: boom"]);

		stopRecording();
		held.release();
		presence.observe();
		expect(edges).toEqual([`${CHILD}:true`]);
		expect(diagnose).toEqual([
			"connection listener failed: boom",
			"connection listener failed: boom",
		]);
	});
});

test("waitUntilSeen stops on cancellation once its wait has started", async () => {
	await withTempDir("pi-subagents-presence-", async (directory) => {
		const { presence, edges } = harness(directory);
		const cancelled = new AbortController();
		let settled = false;
		const waiting = presence
			.waitUntilSeen(CHILD, { timeoutMs: 2_000, signal: cancelled.signal })
			.finally(() => {
				settled = true;
			});
		// Cancellation is read on a poll tick, so the wait has to outlive a few of them.
		await new Promise((resolve) => setTimeout(resolve, 15));
		expect(settled).toBe(false);
		cancelled.abort();

		await expect(waiting).resolves.toBe(false);
		expect(edges).toEqual([]);
	});
});

test("waitUntilSeen follows the lock, then times out or cancels", async () => {
	await withTempDir("pi-subagents-presence-", async (directory) => {
		const { presence, edges, lockPath } = harness(directory);
		const cancelled = new AbortController();
		cancelled.abort();
		await expect(
			presence.waitUntilSeen(CHILD, { timeoutMs: 50, signal: cancelled.signal }),
		).resolves.toBe(false);
		await expect(presence.waitUntilSeen(CHILD, { timeoutMs: 20 })).resolves.toBe(false);
		expect(edges).toEqual([]);

		const held = holdProcessLock(lockPath);
		await expect(presence.waitUntilSeen(CHILD, { timeoutMs: 500 })).resolves.toBe(true);
		// Already seen: the same answer without a second edge.
		await expect(presence.waitUntilSeen(CHILD, { timeoutMs: 500 })).resolves.toBe(true);
		expect(edges).toEqual([`${CHILD}:true`]);
		held.release();
	});
});
