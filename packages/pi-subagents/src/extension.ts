/**
 * The Pi entry: registration only.
 *
 * A child Pi is registered as a bridge client; the parent registers one session lifecycle that
 * assembles its collaborators — report delivery, mailbox transport, presentation host, manager —
 * and then the tools, commands, footer and transcript renderers over it. Everything the session
 * owns is released through the lifecycle's resource registry, in one place.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	createRenderThrottle,
	errorMessage,
	getBackgroundDelivery,
	provideService,
	registerExtensionLifecycle,
} from "@hheei/pi-ext-core";
import { discoverAgents } from "./agent-resolver.js";
import { registerChildBridge } from "./child-bridge.js";
import { registerParentCommands } from "./commands.js";
import { activeControllerRole } from "./controller-role.js";
import type { ChildIdentity, SubagentRecord } from "./domain.js";
import { BRIDGE_ENVIRONMENT_KEYS, isOperationError } from "./domain.js";
import { composeHostPresentation } from "./host-presentation.js";
import { registerSubagentInfo } from "./info.js";
import { createMailboxTransport } from "./mailbox.js";
import { type ParentChannel, SubagentManager } from "./manager.js";
import { transformSubagentsMarkdown } from "./markdown.js";
import { createSubagentOwnership, SUBAGENT_OWNERSHIP_SERVICE } from "./ownership.js";
import { createParentChannel } from "./parent-channel.js";
import { createLaunchResolver, trackLoadedSkills } from "./parent-session.js";
import { sweepUncertainDispatch } from "./receipts.js";
import { createSubagentRegistry } from "./registry.js";
import { launchChild, prepareRuntimeDirectory } from "./runtime.js";
import { persistSubagentIntent } from "./session-bootstrap.js";
import { createSubagentStatus } from "./status.js";
import { registerInteractiveToolActivation } from "./tool-activation.js";
import { registerParentTools } from "./tools.js";

const CHILD_ENV_KEYS = Object.values(BRIDGE_ENVIRONMENT_KEYS);

/** How long startup waits for a child that survived a parent restart to reconnect its bridge. */
const ADOPT_WINDOW_MS = 5_000;
const START_WINDOW_MS = 20_000;

function diagnose(message: string): void {
	if (process.env.DEBUG || process.env.PI_SUBAGENTS_DEBUG) {
		console.error(`pi-subagents: ${message}`);
	}
}

function requiredBridgeValue(env: NodeJS.ProcessEnv, key: string): string {
	const value = env[key];
	if (typeof value !== "string" || value === "") {
		throw new Error("Invalid partial pi-subagents child identity environment");
	}
	return value;
}

function childIdentityFromEnv(env: NodeJS.ProcessEnv): ChildIdentity | undefined {
	const present = CHILD_ENV_KEYS.filter((key) => env[key] !== undefined);
	if (present.length === 0) return undefined;
	return {
		parentSessionId: requiredBridgeValue(env, BRIDGE_ENVIRONMENT_KEYS.parentSessionId),
		subagentId: requiredBridgeValue(env, BRIDGE_ENVIRONMENT_KEYS.childId),
		runtimeIdentity: requiredBridgeValue(env, BRIDGE_ENVIRONMENT_KEYS.runtimeId),
		endpoint: requiredBridgeValue(env, BRIDGE_ENVIRONMENT_KEYS.endpoint),
	};
}

export default function piSubagentsExtension(pi: ExtensionAPI): void {
	const child = childIdentityFromEnv(process.env);
	if (child !== undefined) {
		registerChildBridge(pi, child);
		return;
	}
	registerSubagentInfo(pi);
	registerExtensionLifecycle(pi, {
		key: "@hheei/pi-subagents",
		async start(runtime): Promise<void> {
			const context = runtime.extension;
			const parentSessionId = context.sessionManager.getSessionId();
			const registry = createSubagentRegistry({ parentSessionId });
			sweepUncertainDispatch(registry.path, parentSessionId);
			const controller = activeControllerRole();
			// A launch and a reconnecting child wait on the same bridge connection. The mailbox is opened
			// further down; every caller of this runs after it, so the closure resolves then.
			const waitForBridge = (childId: string, signal?: AbortSignal): Promise<boolean> =>
				mailbox.waitUntilSeen(childId, {
					timeoutMs: START_WINDOW_MS,
					...(signal === undefined ? {} : { signal }),
				});
			// Presentation is chosen once per parent session: herdr-core first, then herdr, then cmux,
			// and a parent with none of them runs every child in the background. A controller is its
			// own entry and keeps every child there. Successful selection stays silent; only actual
			// failures and fallback diagnostics are reported by the launch path.
			const presentation =
				controller === undefined
					? await composeHostPresentation({
							ownerId: parentSessionId,
							registry,
							waitForBridge,
							signal: runtime.signal,
							diagnose,
						})
					: {
							available: false as const,
							reason: "standalone controller keeps children in the background",
						};
			const parentChannel =
				controller ??
				createParentChannel(pi, {
					isIdle: () => context.isIdle(),
					ui: context.ui,
					delivery: getBackgroundDelivery(pi),
					signal: runtime.signal,
				});
			runtime.resources.add("parent-channel", () => parentChannel.dispose());
			let manager!: SubagentManager;
			// Owned work belongs to its owner: an owned child's report never reaches this
			// conversation, so a consumer's review cannot wake the parent by itself. The claim is
			// durable, so a provider that dies first leaves evidence instead of an ordinary child.
			const ownership = createSubagentOwnership({
				parentSessionId,
				statePath: registry.path,
				async stop(id) {
					// A claim can outlive the record it was written before; nothing to end then.
					if ((await registry.get(id)) === undefined) return undefined;
					const stopped = await manager.stop(id);
					return isOperationError(stopped) ? `${id}: ${stopped.reason}` : undefined;
				},
			});
			const channel: ParentChannel = {
				deliver(report) {
					return ownership.guard.deliver(report)
						? Promise.resolve()
						: parentChannel.deliver(report);
				},
			};
			if (controller !== undefined) {
				controller.applied = true;
				const model = context.model;
				if (model !== undefined && model.id !== "unknown") {
					controller.provider = model.provider;
					controller.modelId = model.id;
					const key = await context.modelRegistry.getApiKeyForProvider(model.provider);
					controller.credential = typeof key === "string" && key !== "" ? "present" : "missing";
				}
			}
			// One sqlite file is the ledger and the mailbox. Presence is not liveness.
			const mailbox = createMailboxTransport({
				filePath: registry.path,
				parentSessionId,
				handleRequest: (request) =>
					manager.handleChildRequest(request.childId, request.operation, request.payload),
				diagnose,
			});
			await prepareRuntimeDirectory(diagnose);
			runtime.resources.add("subagent-bridge", () => mailbox.close());
			// A definition names skills the way Pi lists them, so the parent's loaded skill set is
			// the only name → path catalog; a controller already holds the skills it was begun with.
			const trackedSkills = controller === undefined ? trackLoadedSkills(pi) : undefined;
			if (trackedSkills !== undefined) {
				runtime.resources.add("subagent-skill-catalog", () => trackedSkills.dispose());
			}
			const loadedSkills = () => trackedSkills?.current() ?? controller?.skills ?? [];

			manager = new SubagentManager({
				parentSessionId,
				registry,
				channel,
				resolve: createLaunchResolver({ context, pi, registry, skills: loadedSkills }),
				bootstrap(input) {
					return persistSubagentIntent({ registry, ...input });
				},
				bridge: mailbox,
				ownership: ownership.guard,
				launch(record) {
					return launchChild({
						registry,
						record,
						waitForBridge,
						signal: runtime.signal,
						diagnose,
					});
				},
				presentation: {
					reason: presentation.reason,
					...(presentation.available ? { openPanel: presentation.open } : {}),
				},
				// Adoption is a wait, never a spawn: a child that survived this parent reconnects on
				// its own, and one that did not stays recorded until a send starts it again.
				connect(record) {
					return mailbox.waitUntilSeen(record.subagentId, {
						timeoutMs: ADOPT_WINDOW_MS,
						signal: runtime.signal,
					});
				},
				...(presentation.available
					? {
							directory: {
								host: presentation.host,
								list: presentation.list,
								open: async (record: SubagentRecord) => {
									const launch = await presentation.open(record);
									if (launch.handle !== undefined) {
										manager.holdAttachment(record.subagentId, launch.handle);
									}
									if (launch.handle === undefined || launch.failure !== undefined) {
										return { failure: launch.failure ?? "panel did not open" };
									}
									return { id: launch.handle.identity.attachmentId };
								},
								rebind: presentation.rebind,
							},
						}
					: {}),
			});
			controller?.bindManager(manager);
			provideService(runtime, SUBAGENT_OWNERSHIP_SERVICE, ownership.service);
			// Recovery must never take the extension down with it: a registry this version cannot
			// read (for example records written by an older release) is reported in the session and
			// the user is told how to reset it.
			const recovery = await manager.reconcile().catch((error: unknown) => {
				context.ui.notify(
					`Subagent recovery failed: ${errorMessage(error)}. Delete the stale records (or the whole registry file) to reset this parent session's subagent state.`,
					"error",
				);
				return undefined;
			});
			if (recovery?.ok === false) {
				context.ui.notify(
					"Subagent panels could not be listed, so none were reopened. No second runtime was started.",
					"warning",
				);
			}
			if (recovery?.ok === true && recovery.ownedFailures !== undefined) {
				context.ui.notify(
					`Agents owned by a review scope could not be confirmed stopped: ${recovery.ownedFailures.join("; ")}. They stay unavailable until a stop is confirmed.`,
					"warning",
				);
			}
			pi.on("before_agent_start", async () => {
				await manager.ready();
			});
			registerParentTools(pi, manager, await discoverAgents(context.cwd));
			if (typeof pi.registerMarkdownTransformer === "function") {
				pi.registerMarkdownTransformer(transformSubagentsMarkdown);
			}
			const activation = registerInteractiveToolActivation({
				pi,
				manager,
				context,
			});
			runtime.resources.add("interactive-tool-activation", () => activation.dispose());
			registerParentCommands(pi, manager);
			const status = createSubagentStatus(context.ui, runtime.signal);
			let refreshVersion = 0;
			// The manager notifies on every lifecycle transition, and each notification costs an async
			// list plus a full footer rebuild. The footer follows the shared streaming window instead;
			// the first change still paints immediately and the last state is never dropped.
			const repaintStatus = createRenderThrottle(() => {
				if (runtime.signal.aborted) return;
				const version = ++refreshVersion;
				void manager
					.list()
					.then((children) => {
						if (runtime.signal.aborted || version !== refreshVersion) return;
						status.refresh(children);
					})
					.catch((error: unknown) => diagnose(`Subagent status failed: ${errorMessage(error)}`));
			});
			const refreshStatus = (): void => repaintStatus.request();
			const unsubscribe = manager.onChange(refreshStatus);
			refreshStatus();
			runtime.resources.add("subagent-status", () => {
				unsubscribe();
				repaintStatus.dispose();
				status.dispose();
			});
			// One teardown owner for the two, so owned children are stopped while their transport is
			// still reachable no matter how the extension's resources are ordered.
			runtime.resources.add("subagent-manager", async () => {
				const failures = await ownership.dispose("parent shutdown");
				manager.closeLocalConnections();
				if (failures.length > 0) {
					throw new AggregateError(
						failures.map((failure) => new Error(failure)),
						`Owned subagent cleanup failed: ${failures.join(", ")}`,
					);
				}
			});
		},
	});
}
