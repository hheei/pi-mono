/**
 * Which terminal host this parent presents children in, and how one child is opened or rebound
 * there.
 *
 * A panel and a background child differ only in who starts them, so there is one opener: the
 * manager's spawn path and its directory call the same function, and a panel that outlived a
 * parent reload is only ever watched, never reopened. Selection happens once per session; a parent
 * without a host runs every child in the background and says so.
 */
import type { PanelHost, RuntimeAttachment, SubagentRecord } from "./domain.js";
import {
	createCmuxHostAdapter,
	createHcHostAdapter,
	createHerdrHostAdapter,
	createRexHostAdapter,
	type HostAttachment,
	type HostAttachmentIdentity,
	listCmuxAttachments,
	listHcAttachments,
	listHerdrAttachments,
	listRexAttachments,
	rebindCmuxSurface,
	rebindHcTerminal,
	rebindHerdrTab,
	rebindRexBlock,
	selectHostAdapter,
	systemHostCommandRunner,
} from "./host-adapter.js";
import type { HostList } from "./lease.js";
import type { SubagentRegistry } from "./registry.js";
import { type LaunchOutcome, openChildPanel } from "./runtime.js";

export interface HostPresentationOptions {
	/** Sessions and attachments this parent created. */
	readonly ownerId: string;
	readonly registry: Pick<SubagentRegistry, "get" | "update">;
	/** Waits for this child's bridge connection; false when it did not connect in time. */
	readonly waitForBridge: (childId: string, signal?: AbortSignal) => Promise<boolean>;
	readonly signal: AbortSignal;
	readonly diagnose: (message: string) => void;
}

export type HostPresentation =
	| { readonly available: false; readonly reason: string }
	| {
			readonly available: true;
			readonly reason: string;
			readonly host: PanelHost;
			list: () => Promise<HostList>;
			open: (record: SubagentRecord) => Promise<LaunchOutcome<HostAttachment>>;
			/** Watches a panel this parent made; undefined for an attachment that is not a panel. */
			rebind: (attachment: RuntimeAttachment) => HostAttachment | undefined;
	  };

export async function composeHostPresentation(
	options: HostPresentationOptions,
): Promise<HostPresentation> {
	const ownerId = options.ownerId;
	const ownsAttachment = (identity: HostAttachmentIdentity): boolean =>
		identity.createdBy === ownerId;
	// Presentation is chosen once per parent session: herdr-core first, then herdr, then cmux, and a
	// parent with none of them runs every child in the background. Successful selection stays
	// silent; only actual failures and fallback diagnostics are reported by the launch path.
	const selection = await selectHostAdapter({
		adapters: {
			hc: createHcHostAdapter({ ownerId, ownsAttachment }),
			herdr: createHerdrHostAdapter({ ownerId, ownsAttachment }),
			cmux: createCmuxHostAdapter({ ownerId, ownsAttachment }),
			rex: createRexHostAdapter({ ownerId, ownsAttachment }),
		},
	});
	if (!selection.available) return { available: false, reason: selection.reason };
	const host = selection.selectedHost;
	return {
		available: true,
		reason: selection.reason,
		host,
		list: () => listHostAttachments(host),
		open(record) {
			const previous = record.runtime?.attachment;
			return openChildPanel({
				registry: options.registry,
				record,
				host: selection.adapter,
				waitForBridge: options.waitForBridge,
				// A record that moved panels must not leave the old one behind.
				closeOldAttachment:
					previous?.kind === "panel"
						? async () => {
								try {
									const handle = rebindHostAttachment({
										host: previous.host,
										attachmentId: previous.id,
										ownerId,
										ownsAttachment,
									});
									await handle.cleanup();
								} catch {}
							}
						: undefined,
				signal: options.signal,
				diagnose: options.diagnose,
			});
		},
		rebind: (attachment) =>
			attachment.kind === "panel"
				? rebindHostAttachment({
						host: attachment.host,
						attachmentId: attachment.id,
						ownerId,
						ownsAttachment,
					})
				: undefined,
	};
}

/**
 * The host's own listing of what still exists. Recovery asks one question — is this attachment
 * still there? — and each host answers it with its own inventory.
 */
function listHostAttachments(
	host: PanelHost,
	env: NodeJS.ProcessEnv = process.env,
): Promise<HostList> {
	switch (host) {
		case "herdr":
			return listHerdrAttachments(systemHostCommandRunner, 10_000, { env });
		case "cmux":
			return listCmuxAttachments(systemHostCommandRunner, 10_000);
		case "hc":
			return listHcAttachments(systemHostCommandRunner, 10_000);
		case "rex":
			return listRexAttachments(systemHostCommandRunner, 10_000, { env });
	}
}

/** A panel that survived a parent reload is watched, never reopened: the child owns its own TUI. */
function rebindHostAttachment(options: {
	readonly host: PanelHost;
	readonly attachmentId: string;
	readonly ownerId: string;
	readonly ownsAttachment: (identity: HostAttachmentIdentity) => boolean;
}): HostAttachment {
	switch (options.host) {
		case "hc":
			return rebindHcTerminal({
				address: options.attachmentId,
				ownerId: options.ownerId,
				ownsAttachment: options.ownsAttachment,
			});
		case "herdr":
			return rebindHerdrTab({
				tabId: options.attachmentId,
				ownerId: options.ownerId,
				ownsAttachment: options.ownsAttachment,
			});
		case "cmux":
			return rebindCmuxSurface({
				surfaceId: options.attachmentId,
				ownerId: options.ownerId,
				ownsAttachment: options.ownsAttachment,
			});
		case "rex":
			return rebindRexBlock({
				blockId: options.attachmentId,
				ownerId: options.ownerId,
				ownsAttachment: options.ownsAttachment,
			});
	}
}
