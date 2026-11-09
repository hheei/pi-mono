import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { isRecord } from "@hheei/pi-ext-core";

/** One transcript page, as the parent reads it. */
export interface SessionPage {
	readonly entries: readonly unknown[];
	readonly nextCursor?: number;
}

/** Every JSON entry of a Pi session file on disk. A corrupted line is not an entry. */
export async function readSessionEntries(filePath: string): Promise<readonly unknown[]> {
	const content = await readFile(filePath, "utf8");
	const entries: unknown[] = [];
	for (const line of content.split("\n")) {
		const trimmed = line.trim();
		if (trimmed.length > 0) {
			try {
				entries.push(JSON.parse(trimmed));
			} catch {
				// Ignore corrupted line
			}
		}
	}
	return entries;
}

/** One transcript page, parsed only through the requested window. */
export async function readSessionPage(
	filePath: string,
	cursor: number,
	limit: number,
): Promise<SessionPage | undefined> {
	const entries: unknown[] = [];
	let index = 0;
	let past = false;
	const stream = createReadStream(filePath, { encoding: "utf8" });
	stream.on("error", () => {
		// The async iterator rejects with the same error; the listener keeps it from escaping.
	});
	const lines = createInterface({ input: stream, crlfDelay: Infinity });
	try {
		for await (const line of lines) {
			const trimmed = line.trim();
			if (trimmed.length === 0) continue;
			let parsed: unknown;
			try {
				parsed = JSON.parse(trimmed);
			} catch {
				continue;
			}
			if (index >= cursor) {
				if (entries.length >= limit) {
					past = true;
					break;
				}
				entries.push(parsed);
			}
			index += 1;
		}
	} catch {
		return undefined;
	} finally {
		lines.close();
		stream.destroy();
	}
	if (index === 0 && entries.length === 0) return undefined;
	return { entries, ...(past ? { nextCursor: cursor + entries.length } : {}) };
}

/** The session's last conversational message is an assistant reply that already finished. */
export function persistedReplyFinished(entries: readonly unknown[]): boolean {
	for (let index = entries.length - 1; index >= 0; index -= 1) {
		const entry = entries[index];
		if (!isRecord(entry) || entry.type !== "message" || !isRecord(entry.message)) continue;
		const message = entry.message;
		if (message.role === "user") return false;
		if (message.role !== "assistant") continue;
		return (
			message.stopReason !== "error" &&
			message.stopReason !== "aborted" &&
			message.stopReason !== "pending" &&
			message.stopReason !== "deferred"
		);
	}
	return false;
}
