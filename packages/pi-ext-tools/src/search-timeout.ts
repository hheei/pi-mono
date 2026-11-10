/** Wall-clock budget owned by grep and find. */
export const SEARCH_TIMEOUT_MS = 20_000;

/** Default foreground Bash timeout for search commands includes 5s of process overhead. */
export const SEARCH_BASH_TIMEOUT_SECONDS = SEARCH_TIMEOUT_MS / 1000 + 5;

/** Recovery guidance for a search that hit the shared budget. */
export const GREP_TIMEOUT_RECOVERY =
	"Search timed out. Narrow the scope: set path to a subdirectory or file, add a glob, or use a more specific pattern.";

export const FIND_TIMEOUT_RECOVERY =
	"Search timed out. Narrow the scope: set path to a directory prefix or glob, add exclude, or use more specific terms.";
