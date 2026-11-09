import type { Skill } from "@earendil-works/pi-coding-agent";
import { beforeEach, expect, test, vi } from "vitest";
import {
	createLaunchResolver,
	skillCatalogFromLoaded,
	trackLoadedSkills,
} from "../src/parent-session.js";
import { resolveSubagentLaunch } from "../src/session-bootstrap.js";

vi.mock("../src/session-bootstrap.js", () => ({ resolveSubagentLaunch: vi.fn() }));

const resolve = vi.mocked(resolveSubagentLaunch);

beforeEach(() => {
	resolve.mockReset();
	resolve.mockResolvedValue("config" as never);
});

const skill: Skill = {
	name: "code-review",
	description: "Two-axis review",
	filePath: "/fixtures/skills/code-review/SKILL.md",
	baseDir: "/fixtures/skills/code-review",
	sourceInfo: {
		path: "/fixtures/skills",
		source: "agents",
		scope: "user",
		origin: "top-level",
	},
	disableModelInvocation: false,
};

test("the loaded skill list becomes the name to path catalog a definition resolves", () => {
	// Pi hands over name, description and both paths; a definition names the skill, so the file
	// path is what the child has to be launched with.
	expect(skillCatalogFromLoaded([skill])).toEqual([
		{ name: "code-review", path: "/fixtures/skills/code-review/SKILL.md" },
	]);
});

test("the catalog follows the skills Pi publishes before each prompt", () => {
	let handler: ((event: unknown) => void) | undefined;
	const unsubscribe = vi.fn();
	const tracker = trackLoadedSkills({
		on(_event: string, next: (event: unknown) => void) {
			handler = next;
			return unsubscribe;
		},
	} as never);

	expect(tracker.current()).toEqual([]);
	handler?.({ systemPromptOptions: { skills: [skill] } });
	expect(tracker.current()).toEqual([
		{ name: "code-review", path: "/fixtures/skills/code-review/SKILL.md" },
	]);
	// A prompt without a skill list publishes an empty catalog, not the previous one.
	handler?.({});
	expect(tracker.current()).toEqual([]);

	tracker.dispose();
	expect(unsubscribe).toHaveBeenCalledOnce();
});

function resolver(options: {
	readonly model?: () => unknown;
	readonly thinkingLevel?: string | undefined;
	readonly piThinking?: string;
	readonly listed?: () => Promise<unknown[]>;
}) {
	const modelRegistry = { getApiKeyForProvider: vi.fn() };
	return createLaunchResolver({
		context: {
			cwd: "/work",
			modelRegistry,
			get model() {
				return options.model === undefined
					? { provider: "anthropic", id: "claude" }
					: options.model();
			},
			thinkingLevel: options.thinkingLevel,
		} as never,
		pi: { getThinkingLevel: () => options.piThinking } as never,
		registry: { list: options.listed ?? (async () => []) } as never,
		skills: () => skillCatalogFromLoaded([skill]),
	});
}

const input = { task: "review it", agent: "worker" } as never;

test("a session without a model cannot resolve a launch", async () => {
	await expect(resolver({ model: () => undefined })(input)).rejects.toThrow(
		"No parent model is selected",
	);
	expect(resolve).not.toHaveBeenCalled();
});

test("the parent model, thinking level and skill catalog reach the launch", async () => {
	await expect(resolver({ thinkingLevel: "high" })(input)).resolves.toBe("config");
	expect(resolve).toHaveBeenCalledWith({
		input,
		cwd: "/work",
		modelRegistry: { getApiKeyForProvider: expect.any(Function) },
		skillCatalog: [{ name: "code-review", path: "/fixtures/skills/code-review/SKILL.md" }],
		existingSubagentIds: [],
		enforceEnabled: true,
		parent: { model: { provider: "anthropic", id: "claude" }, thinking: "high" },
	});
});

test("Pi's own thinking level stands in when the context carries none", async () => {
	await resolver({ thinkingLevel: undefined, piThinking: "low" })(input);
	expect(resolve).toHaveBeenCalledWith(
		expect.objectContaining({ parent: expect.objectContaining({ thinking: "low" }) }),
	);
	await expect(
		resolver({ thinkingLevel: undefined, piThinking: "sideways" })(input),
	).rejects.toThrow("Unsupported parent thinking level: sideways");
});

test("a child id is allocated against this session's recorded children", async () => {
	await resolver({
		thinkingLevel: "off",
		listed: () => Promise.reject(new Error("unreadable ledger")),
	})(input);
	expect(resolve).toHaveBeenCalledWith(expect.objectContaining({ existingSubagentIds: [] }));

	resolve.mockClear();
	await resolver({
		thinkingLevel: "off",
		listed: async () => [{ subagentId: "agent-1" }, { subagentId: "agent-2" }],
	})(input);
	expect(resolve).toHaveBeenCalledWith(
		expect.objectContaining({ existingSubagentIds: ["agent-1", "agent-2"] }),
	);
});
