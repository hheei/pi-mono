/**
 * The Pi session facts a delegation is resolved against.
 *
 * Pi owns the model, the thinking level, the cwd, the model registry and the skills it loaded for
 * this session; the spawn chain needs exactly those. Reading them here keeps the entry points to
 * registration and lets a controller entry describe its runtime with the same vocabulary.
 */
import type { ExtensionAPI, ExtensionContext, Skill } from "@earendil-works/pi-coding-agent";
import type { SkillCatalogEntry } from "./agent-resolver.js";
import type { EffectiveLaunchConfig, SpawnSubagentInput } from "./domain.js";
import { isThinkingLevel } from "./domain.js";
import type { SubagentRegistry } from "./registry.js";
import { resolveSubagentLaunch } from "./session-bootstrap.js";

/**
 * Pi publishes the skills it loaded with every prompt; a definition names them the same way, so
 * the launch path needs exactly the name and the file path from that list.
 */
export function skillCatalogFromLoaded(skills: readonly Skill[]): readonly SkillCatalogEntry[] {
	return skills.map((skill) => ({ name: skill.name, path: skill.filePath }));
}

export interface LoadedSkills {
	current(): readonly SkillCatalogEntry[];
	/** Ends the subscription; the catalog keeps the last list Pi published. */
	dispose(): void;
}

/**
 * The parent's loaded skill set is the only name → path catalog a definition can resolve against,
 * because Pi hands it over before every prompt of this session.
 */
export function trackLoadedSkills(pi: Pick<ExtensionAPI, "on">): LoadedSkills {
	let catalog: readonly SkillCatalogEntry[] = [];
	const unsubscribe = pi.on("before_agent_start", (event) => {
		const skills =
			(event.systemPromptOptions as { skills?: readonly Skill[] } | undefined)?.skills ?? [];
		catalog = skillCatalogFromLoaded(skills);
	});
	return { current: () => catalog, dispose: unsubscribe };
}

export interface LaunchResolverOptions {
	readonly context: Pick<ExtensionContext, "model" | "thinkingLevel" | "cwd" | "modelRegistry">;
	/** Pi's own answer when the session context carries no thinking level. */
	readonly pi: Pick<ExtensionAPI, "getThinkingLevel">;
	readonly registry: Pick<SubagentRegistry, "list">;
	/** Read per dispatch: Pi publishes a new skill list before each prompt. */
	readonly skills: () => readonly SkillCatalogEntry[];
}

/** Turns one spawn input into the immutable launch configuration this session can start. */
export function createLaunchResolver(
	options: LaunchResolverOptions,
): (input: SpawnSubagentInput) => Promise<EffectiveLaunchConfig> {
	return async (input) => {
		const { context } = options;
		const model = context.model;
		if (model === undefined) throw new Error("No parent model is selected");
		const thinking = context.thinkingLevel ?? options.pi.getThinkingLevel();
		if (!isThinkingLevel(thinking)) {
			throw new Error(`Unsupported parent thinking level: ${thinking}`);
		}
		// A child id is allocated against what this session already recorded; an unreadable ledger
		// leaves the primary key as the backstop.
		const records = await options.registry.list().catch(() => []);
		return resolveSubagentLaunch({
			input,
			cwd: context.cwd,
			modelRegistry: context.modelRegistry,
			skillCatalog: options.skills(),
			existingSubagentIds: records.map((record) => record.subagentId),
			enforceEnabled: true,
			parent: { model: { provider: model.provider, id: model.id }, thinking },
		});
	};
}
