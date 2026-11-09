import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { errorMessage } from "@hheei/pi-ext-core";
import { processLockHeld, processLockPath } from "./process-lock.js";

/**
 * Which children of this parent are still alive on the Pi bridge. A child holds its process lock
 * for its whole lifetime, so the lock directory and its probe are the only presence truth; the
 * SQLite request/response rows carry no presence meaning of their own. One owner keeps the seen
 * set, so callers cannot disagree about who is connected or emit the same edge twice.
 */
export interface ProcessPresence {
	/**
	 * A conservative query, not a lookup of the seen set: only a lock the probe reads as free means
	 * "not connected", so a child whose lock cannot be read still answers true even before any scan
	 * has seen it. Retaining a known child through a probe failure is `observe`'s job.
	 */
	isConnected(childId: string): boolean;
	/** One directory scan and the connection edges it implies. The caller owns the schedule. */
	observe(): void;
	/** Notice a child whose command arrived before a scan saw its lock. */
	markSeen(childId: string): void;
	disconnect(childId: string): void;
	onConnectionChange(listener: (childId: string, connected: boolean) => void): () => void;
	waitUntilSeen(
		childId: string,
		options: { readonly timeoutMs: number; readonly signal?: AbortSignal },
	): Promise<boolean>;
}

export function createProcessPresence(options: {
	readonly filePath: string;
	readonly parentSessionId: string;
	readonly pollMs: number;
	readonly diagnose?: (message: string) => void;
}): ProcessPresence {
	const seen = new Set<string>();
	const listeners = new Set<(childId: string, connected: boolean) => void>();

	const emitConnection = (childId: string, connected: boolean): void => {
		for (const listener of [...listeners]) {
			try {
				listener(childId, connected);
			} catch (error) {
				options.diagnose?.(`connection listener failed: ${errorMessage(error)}`);
			}
		}
	};

	const connect = (childId: string): void => {
		if (seen.has(childId)) return;
		seen.add(childId);
		emitConnection(childId, true);
	};

	/** `undefined` means the probe itself failed, which is not evidence that the child is gone. */
	const probe = (childId: string): boolean | undefined => {
		const lockPath = processLockPath(options.filePath, options.parentSessionId, childId);
		if (lockPath === undefined) return false;
		try {
			return processLockHeld(lockPath);
		} catch (error) {
			options.diagnose?.(`could not probe the process lock for ${childId}: ${errorMessage(error)}`);
			return undefined;
		}
	};

	return {
		isConnected(childId) {
			return probe(childId) !== false;
		},
		observe() {
			const directory = join(dirname(options.filePath), "locks", options.parentSessionId);
			let names: string[] = [];
			try {
				names = readdirSync(directory);
			} catch (error) {
				if (!isMissing(error)) {
					options.diagnose?.(`could not read process locks: ${errorMessage(error)}`);
					return;
				}
			}
			const heldNow = new Set<string>();
			for (const name of names) {
				if (!name.endsWith(".lock")) continue;
				const childId = name.slice(0, -".lock".length);
				const held = probe(childId);
				if (held === true || (held === undefined && seen.has(childId))) heldNow.add(childId);
			}
			// A child that appeared and one that vanished can show up in the same scan: report the
			// new connection first, then the loss.
			for (const childId of heldNow) connect(childId);
			for (const childId of [...seen]) {
				if (heldNow.has(childId)) continue;
				seen.delete(childId);
				emitConnection(childId, false);
			}
		},
		markSeen(childId) {
			if (seen.has(childId)) return;
			if (probe(childId) !== true) return;
			connect(childId);
		},
		disconnect(childId) {
			if (probe(childId) !== false) return;
			if (seen.delete(childId)) emitConnection(childId, false);
		},
		onConnectionChange(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		async waitUntilSeen(childId, waitOptions) {
			const started = Date.now();
			while (Date.now() - started < waitOptions.timeoutMs) {
				if (waitOptions.signal?.aborted === true) return false;
				if (probe(childId) === true) {
					connect(childId);
					return true;
				}
				await delay(options.pollMs);
			}
			return false;
		},
	};
}

function isMissing(error: unknown): boolean {
	return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => {
		const timer = setTimeout(resolve, ms);
		timer.unref?.();
	});
}
