/**
 * Proposals under review (DECISIONS #50): changes that live next to the original until they
 * are accepted or dropped. Only `pnpm dev` shows them, with the choices the review overlay
 * saves in `.proposals.json`; a build always renders the original. Pages, components and
 * `content.ts` ask `chosen(id)`; the overlay (`integrations/proposals/`) toggles them.
 */

/** The variant chosen for each proposal that is on, by id: `{ p23: 'a' }`. */
export type Choices = Record<string, string>;

/** What `.proposals.json` holds. */
export interface ProposalState {
	/** The proposals that are on, with their variant. */
	choices: Choices;
	/**
	 * Set only for the length of one render by the overlay's endpoint: a proposal forced on
	 * (variant) or off (null), to compare a page with and without it.
	 */
	override?: Record<string, string | null>;
	/** Saved combinations of choices, by name. */
	presets?: Record<string, Choices>;
}

/** The state file, at the root of the repo (gitignored): the dev server runs from there. */
export const STATE_FILE = '.proposals.json';

declare global {
	var __proposalsUsed: Set<string> | undefined;
}

// The ids asked during the current render. On globalThis: the dev middleware that reads it and
// the pages that fill it can be different module instances of the same process.
const used = (globalThis.__proposalsUsed ??= new Set<string>());

/** The choices in effect: the saved ones with the endpoint's override on top. */
export function effectiveChoices(state: ProposalState): Choices {
	const choices = { ...state.choices };
	for (const [id, variant] of Object.entries(state.override ?? {})) {
		if (variant === null) delete choices[id];
		else choices[id] = variant;
	}
	return choices;
}

function readChoices(): Choices {
	if (!import.meta.env.DEV) return {};
	// No static `node:fs` import: this module also runs in the browser and on workerd, where the
	// routes rendered on the Worker (404, root) show the originals.
	const fs = globalThis.process?.getBuiltinModule?.('node:fs');
	if (!fs) return {};
	let raw: string;
	try {
		raw = fs.readFileSync(STATE_FILE, 'utf8');
	} catch (error) {
		// No file yet: nothing is on. Any other error is a real one.
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
		throw error;
	}
	return effectiveChoices(JSON.parse(raw) as ProposalState);
}

/**
 * The variant of a proposal this render shows, or null for the original. Always null in a
 * build. The ask is recorded, so the overlay knows which proposals a page depends on.
 */
export function chosen(id: string): string | null {
	if (!import.meta.env.DEV) return null;
	used.add(id);
	return readChoices()[id] ?? null;
}

/** Empties the record of asked proposals, before a render. */
export function resetUsed(): void {
	used.clear();
}

/** The proposals asked since the last reset, sorted. */
export function usedProposals(): string[] {
	return [...used].sort();
}

/**
 * The tokens of `<html data-proposals>` for the styles and scripts of a proposal: `p19` when
 * it is on and `p19-b` for its variant, so CSS reads `:root[data-proposals~='p19']`.
 * Undefined in a build, and with nothing on.
 */
export function proposalTokens(): string | undefined {
	const choices = readChoices();
	const tokens = Object.entries(choices).flatMap(([id, variant]) => [id, `${id}-${variant}`]);
	return tokens.length ? tokens.join(' ') : undefined;
}

/**
 * Whether a proposal is on in the page, for client scripts: read from `<html data-proposals>`.
 * With a variant, whether that variant is the one on.
 */
export function isOn(id: string, variant?: string): boolean {
	const tokens = document.documentElement.dataset.proposals?.split(' ') ?? [];
	return tokens.includes(variant ? `${id}-${variant}` : id);
}

/** A content file that is the variant of another: `it.p23.md` (variant a) or `it.p23-b.md`. */
export interface VariantKey {
	/** The key of the original: `it`. */
	base: string;
	proposal: string;
	variant: string;
}

/** The variant a content key names, or null for an original: `it.p23-b` is p23, variant b. */
export function parseVariantKey(key: string): VariantKey | null {
	const match = /^([^.]+)\.(p\d+)(?:-([a-z]))?$/.exec(key);
	if (!match) return null;
	return { base: match[1], proposal: match[2], variant: match[3] ?? 'a' };
}

/** A variant of a value, with the proposal that brings it. */
export interface Variant<T> {
	proposal: string;
	variant: string;
	value: T;
}

/**
 * The variant that is on among those of a value, or the original. Every proposal is asked,
 * even when off, so a page depends on it while it is off too.
 */
export function pickVariant<T>(original: T, variants: Variant<T>[]): T {
	let picked = original;
	for (const v of variants) if (chosen(v.proposal) === v.variant) picked = v.value;
	return picked;
}
