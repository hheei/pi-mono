import { beforeEach, expect, test, vi } from "vitest";
import type { SubagentRecord } from "../src/domain.js";
import {
	createHerdrHostAdapter,
	listHerdrAttachments,
	rebindHcTerminal,
	rebindHerdrTab,
	selectHostAdapter,
	systemHostCommandRunner,
} from "../src/host-adapter.js";
import { composeHostPresentation } from "../src/host-presentation.js";
import { openChildPanel } from "../src/runtime.js";

vi.mock("../src/host-adapter.js", () => ({
	createCmuxHostAdapter: vi.fn(() => ({ kind: "cmux" })),
	createHcHostAdapter: vi.fn(() => ({ kind: "hc" })),
	createHerdrHostAdapter: vi.fn(() => ({ kind: "herdr" })),
	createRexHostAdapter: vi.fn(() => ({ kind: "rex" })),
	listCmuxAttachments: vi.fn(),
	listHcAttachments: vi.fn(),
	listHerdrAttachments: vi.fn(),
	listRexAttachments: vi.fn(),
	rebindCmuxSurface: vi.fn(),
	rebindHcTerminal: vi.fn(),
	rebindHerdrTab: vi.fn(),
	rebindRexBlock: vi.fn(),
	selectHostAdapter: vi.fn(),
	systemHostCommandRunner: vi.fn(),
}));
vi.mock("../src/runtime.js", () => ({ openChildPanel: vi.fn() }));

beforeEach(() => {
	vi.clearAllMocks();
});

const adapter = { kind: "herdr", probe: vi.fn(), open: vi.fn() };

function options() {
	return {
		ownerId: "session-1",
		registry: { get: vi.fn(), update: vi.fn() } as never,
		waitForBridge: vi.fn(async () => true),
		signal: new AbortController().signal,
		diagnose: vi.fn(),
	};
}

/** Only the fields the opener reads are populated. */
function record(attachment?: "panel" | "process"): SubagentRecord {
	return {
		subagentId: "agent-1",
		parentSessionId: "session-1",
		...(attachment === "panel"
			? {
					runtime: {
						runtimeIdentity: "r",
						endpoint: "/x",
						attachment: { kind: "panel", host: "herdr", id: "tab-9" },
					},
				}
			: attachment === "process"
				? {
						runtime: {
							runtimeIdentity: "r",
							endpoint: "/x",
							attachment: { kind: "process", pid: 4242 },
						},
					}
				: {}),
	} as SubagentRecord;
}

test("a parent without a host keeps every child in the background and says why", async () => {
	vi.mocked(selectHostAdapter).mockResolvedValue({
		available: false,
		selectedHost: null,
		reason: "no terminal host runs this process",
	});
	await expect(composeHostPresentation(options())).resolves.toEqual({
		available: false,
		reason: "no terminal host runs this process",
	});
});

test("the selected host owns listing, opening and rebinding", async () => {
	const deps = options();
	vi.mocked(selectHostAdapter).mockResolvedValue({
		available: true,
		selectedHost: "herdr",
		adapter: adapter as never,
		reason: "herdr runs this process",
	});
	vi.mocked(listHerdrAttachments).mockResolvedValue({ known: false });
	const handle = { identity: { host: "herdr", attachmentId: "tab-1", createdBy: "session-1" } };
	vi.mocked(openChildPanel).mockResolvedValue({ handle } as never);

	const presentation = await composeHostPresentation(deps);
	if (!presentation.available) throw new Error("expected a selected host");
	expect(presentation.reason).toBe("herdr runs this process");
	expect(createHerdrHostAdapter).toHaveBeenCalledWith({
		ownerId: "session-1",
		ownsAttachment: expect.any(Function),
	});
	// Ownership is the owner id the adapter was built with, nothing else.
	const owns = vi.mocked(createHerdrHostAdapter).mock.calls[0]?.[0]?.ownsAttachment;
	expect(owns?.({ host: "herdr", attachmentId: "tab-1", createdBy: "session-1" })).toBe(true);
	expect(owns?.({ host: "herdr", attachmentId: "tab-1", createdBy: "someone-else" })).toBe(false);

	await expect(presentation.list()).resolves.toEqual({ known: false });
	expect(listHerdrAttachments).toHaveBeenCalledWith(systemHostCommandRunner, 10_000, {
		env: process.env,
	});

	const fresh = record();
	await expect(presentation.open(fresh)).resolves.toEqual({ handle });
	expect(openChildPanel).toHaveBeenCalledWith(
		expect.objectContaining({
			registry: deps.registry,
			record: fresh,
			host: adapter,
			waitForBridge: deps.waitForBridge,
			signal: deps.signal,
			diagnose: deps.diagnose,
		}),
	);
	expect(vi.mocked(openChildPanel).mock.calls[0]?.[0]?.closeOldAttachment).toBeUndefined();

	expect(presentation.rebind({ kind: "process", pid: 4242 })).toBeUndefined();
	vi.mocked(rebindHcTerminal).mockReturnValue("attachment" as never);
	expect(presentation.rebind({ kind: "panel", host: "hc", id: "term-1" })).toBe("attachment");
	expect(rebindHcTerminal).toHaveBeenCalledWith({
		address: "term-1",
		ownerId: "session-1",
		ownsAttachment: expect.any(Function),
	});
});

test("a record that moved panels closes the one it left", async () => {
	const deps = options();
	vi.mocked(selectHostAdapter).mockResolvedValue({
		available: true,
		selectedHost: "herdr",
		adapter: adapter as never,
		reason: "herdr runs this process",
	});
	const cleanup = vi.fn(async () => ({ stdout: "", stderr: "", code: 0 }));
	vi.mocked(rebindHerdrTab).mockReturnValue({ cleanup } as never);
	vi.mocked(openChildPanel).mockResolvedValue({} as never);

	const presentation = await composeHostPresentation(deps);
	if (!presentation.available) throw new Error("expected a selected host");
	await presentation.open(record("panel"));

	// The opener closes the panel it left; a folder this parent did not create is not its to close.
	await vi.mocked(openChildPanel).mock.calls[0]?.[0]?.closeOldAttachment?.();
	expect(rebindHerdrTab).toHaveBeenCalledWith({
		tabId: "tab-9",
		ownerId: "session-1",
		ownsAttachment: expect.any(Function),
	});
	expect(cleanup).toHaveBeenCalledOnce();
});

test("a background record leaves no panel to close", async () => {
	const deps = options();
	vi.mocked(selectHostAdapter).mockResolvedValue({
		available: true,
		selectedHost: "herdr",
		adapter: adapter as never,
		reason: "herdr runs this process",
	});
	vi.mocked(openChildPanel).mockResolvedValue({} as never);

	const presentation = await composeHostPresentation(deps);
	if (!presentation.available) throw new Error("expected a selected host");
	await presentation.open(record("process"));

	expect(vi.mocked(openChildPanel).mock.calls[0]?.[0]?.closeOldAttachment).toBeUndefined();
});
