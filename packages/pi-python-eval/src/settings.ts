import {
	createJsonSettingsStorage,
	defaultExtensionSettingsPaths,
	type ExtensionSettingsPaths,
	readMergedJsonSettingsSection,
	type SettingsProvider,
} from "@hheei/pi-ext-core";
import { readGlobalSettingsGroup } from "./global-settings.js";

const GROUP = "eval";

export const DEFAULT_EVAL_PYTHON_BIN = "";

export interface EvalSettings {
	readonly pythonBin: string | undefined;
}

export interface EvalSettingsProviderOptions {
	readonly path?: string;
}

export interface LoadEvalSettingsOptions {
	readonly paths?: ExtensionSettingsPaths;
	readonly signal?: AbortSignal;
}

function parsePythonBin(fields: Readonly<Record<string, unknown>> | undefined): string | undefined {
	const raw = typeof fields?.pythonBin === "string" ? fields.pythonBin.trim() : "";
	return raw === "" ? undefined : raw;
}

/** Reads global eval configuration synchronously without dynamic enablement flags. */
export function readEvalSettings(path?: string): EvalSettings {
	return { pythonBin: parsePythonBin(readGlobalSettingsGroup(GROUP, path)) };
}

/**
 * Loads eval configuration for a session cwd, merging `<agent-dir>/ext_settings.json` with
 * `<cwd>/.pi/ext_settings.json` (project overrides global; empty string resets to auto).
 */
export async function loadEvalSettings(
	cwd: string,
	options: LoadEvalSettingsOptions = {},
): Promise<EvalSettings> {
	const paths = options.paths ?? defaultExtensionSettingsPaths(cwd);
	try {
		const section = await readMergedJsonSettingsSection({
			paths,
			section: GROUP,
			...(options.signal === undefined ? {} : { signal: options.signal }),
		});
		return { pythonBin: parsePythonBin(section.merged) };
	} catch (error) {
		if (options.signal?.aborted) throw error;
		return readEvalSettings(paths.globalPath);
	}
}

export function createEvalSettingsProvider(
	options: EvalSettingsProviderOptions = {},
): SettingsProvider {
	return {
		id: "pi-python-eval.eval",
		title: "Eval",
		origin: "@hheei/pi-python-eval",
		description: "Configure Python interpreter for trusted local Python Eval.",
		groups: [
			{
				id: GROUP,
				title: "",
				fields: [
					{
						id: "pythonBin",
						label: "Python interpreter",
						type: "path",
						defaultValue: DEFAULT_EVAL_PYTHON_BIN,
						description:
							"Interpreter used by the default Python kernel. (auto) prefers a project .venv in or above cwd, then python3 or python on PATH. Supports project overrides in .pi/ext_settings.json. Changes apply after reload or a new session.",
						format: (value) => (value ? String(value) : "(auto)"),
						parse: (value) => value.trim(),
					},
				],
			},
		],
		storage: createJsonSettingsStorage({
			...(options.path === undefined ? {} : { path: options.path }),
			group: GROUP,
		}),
	};
}
