import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { DiscoveredAgent } from "../src/agent-resolver.js";
import piSubagentsExtension from "../src/extension.js";
import { registerParentTools } from "../src/tools.js";

interface RegisteredTool {
	readonly name: string;
	readonly description: string;
	readonly promptSnippet?: string;
	readonly promptGuidelines?: readonly string[];
}

function fakePi(): {
	readonly pi: ExtensionAPI;
	readonly tools: RegisteredTool[];
	readonly events: string[];
} {
	const tools: RegisteredTool[] = [];
	const events: string[] = [];
	const pi = {
		registerTool(tool: RegisteredTool) {
			tools.push(tool);
		},
		registerCommand() {
			return undefined;
		},
		on(event: string) {
			events.push(event);
		},
	} as unknown as ExtensionAPI;
	return { pi, tools, events };
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe("extension branch", () => {
	test("registers four parent tools without injecting system prompt guidance", () => {
		const { pi, tools } = fakePi();
		registerParentTools(pi, { closeLocalConnections: vi.fn() } as never, []);
		expect(tools.map((tool) => tool.name)).toEqual([
			"agents_delegate",
			"agents_get",
			"agents_stop",
			"agents_dashboard",
		]);
		for (const tool of tools) {
			expect(tool.promptSnippet).toBeUndefined();
			expect(tool.promptGuidelines).toBeUndefined();
		}
		expect(tools[0]?.description).toContain("Delegate work to an agent");
		expect(tools[0]?.description).toContain("<available_agents>\nNone.\n</available_agents>");
		expect(tools[0]?.description).toContain("Results are delivered automatically");
		expect(tools[0]?.description).toContain("instead of polling agents_get");
		expect(tools[1]?.description).toContain("the newest by default");
		expect(tools[2]?.description).toContain("Open delegations end as failed");
		expect(tools[3]?.description).toContain("runtime state and latest delegation");
	});

	test("spawn description lists visible enabled agents with their roles", () => {
		const { pi, tools } = fakePi();
		const agents: DiscoveredAgent[] = [
			{
				name: "worker",
				path: "/worker.md",
				body: "Implement",
				enabled: true,
				frontmatter: { description: " Implements changes. " },
			},
			{
				name: "hidden",
				path: "/hidden.md",
				body: "Private",
				enabled: true,
				frontmatter: { hidden: true },
			},
			{ name: "disabled", path: "/disabled.md", body: "Disabled", enabled: false, frontmatter: {} },
			{ name: "reviewer", path: "/reviewer.md", body: "Review", enabled: true, frontmatter: {} },
		];
		registerParentTools(pi, {} as never, agents);
		expect(tools[0]?.description).toContain(
			"<available_agents>\n- reviewer: No description provided.\n- worker: Implements changes.\n</available_agents>",
		);
		expect(tools[0]?.description).not.toContain("- hidden:");
		expect(tools[0]?.description).not.toContain("- disabled:");
	});

	test("child only receives contact_parent and registers bridge lifecycle listeners", () => {
		const previous = process.env;
		process.env = {
			...previous,
			PI_SUBAGENTS_PARENT_SESSION_ID: "p",
			PI_SUBAGENTS_CHILD_ID: "c",
			PI_SUBAGENTS_RUNTIME_ID: "r",
			PI_SUBAGENTS_ENDPOINT: "/x",
		};
		try {
			const { pi, tools, events } = fakePi();
			piSubagentsExtension(pi);
			expect(tools.map((tool) => tool.name)).toEqual(["contact_parent"]);
			expect(tools[0]?.description).toContain("BLOCKED");
			expect(events).toEqual(
				expect.arrayContaining([
					"input",
					"agent_start",
					"agent_end",
					"session_start",
					"session_shutdown",
				]),
			);
		} finally {
			process.env = previous;
		}
	});

	test("partial or malformed identity fails closed", () => {
		const previous = process.env;
		process.env = { PI_SUBAGENTS_CHILD_ID: "c" };
		try {
			expect(() => piSubagentsExtension(fakePi().pi)).toThrow(/partial/);
		} finally {
			process.env = previous;
		}
	});
});
