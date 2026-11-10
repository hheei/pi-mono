import type { ApplyPatchOperationStatus } from "./outcome.js";

/**
 * Mutation outcomes use the same Nerd Font vocabulary as framed tool status.
 * One outcome uses the same symbol wherever it is rendered.
 */
export const MUTATION_GLYPH: Record<ApplyPatchOperationStatus, string> = {
	pending: "󰄰",
	applied: "󰄴",
	partial: "󰪠",
	fuzzy: "󰾞",
	unconfirmed: "󰘥",
	not_applied: "󰍷",
	rejected: "󰅚",
};

export const MUTATION_TONE: Record<
	ApplyPatchOperationStatus,
	"success" | "warning" | "dim" | "error"
> = {
	pending: "dim",
	applied: "success",
	partial: "warning",
	fuzzy: "warning",
	unconfirmed: "warning",
	not_applied: "dim",
	rejected: "error",
};
