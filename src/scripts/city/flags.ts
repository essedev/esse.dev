/**
 * The switches of the city's optional features. Each feature a module adds hangs on one of
 * these, off by default: the tuning panel (dev only) lists them and flips them, the shaders
 * read them as bits of `uFlags` (FLAG_GLSL), the scripts with `flagOn`.
 *
 * A new feature adds its line to FLAGS, at the end: the position is the bit.
 */
export interface Flag {
	id: string;
	/** What the panel shows. */
	label: string;
	/** The file that owns the feature. */
	module: string;
}

export const FLAGS = [
	{ id: 'glass', label: 'Glass that reflects (Fresnel)', module: 'materials.ts' },
	{ id: 'grime', label: 'Dirt and streaks on metal and concrete', module: 'materials.ts' },
	{ id: 'wetAsphalt', label: 'Wet asphalt with reflections', module: 'materials.ts' },
	{ id: 'ledPixels', label: 'LED screens with pixels', module: 'materials.ts' },
	{ id: 'content', label: 'Real content on screens and blimp', module: 'screens.ts' },
	{ id: 'navigation', label: 'A shot for each section', module: 'direction.ts' },
	{ id: 'weather', label: "Milan's hour and weather", module: 'environment.ts' }
] as const satisfies readonly Flag[];

export type FlagId = (typeof FLAGS)[number]['id'];

const on = new Set<FlagId>();
const listeners = new Set<() => void>();

/** Whether a feature is switched on. */
export const flagOn = (id: FlagId) => on.has(id);

/** Switches a feature and tells who listens. */
export function setFlag(id: FlagId, value: boolean) {
	if (on.has(id) === value) return;
	if (value) on.add(id);
	else on.delete(id);
	for (const listener of listeners) listener();
}

/** Calls `listener` whenever a switch flips. */
export function onFlags(listener: () => void) {
	listeners.add(listener);
}

/** The switches as bits, for the `uFlags` uniform. */
export const flagBits = () =>
	FLAGS.reduce((bits, f, i) => (on.has(f.id) ? bits | (1 << i) : bits), 0);

/** GLSL: `uFlags`, a constant per switch (`F_GLASS`, `F_WET_ASPHALT`...) and `flag(F_...)`. */
export const FLAG_GLSL =
	'uniform highp int uFlags;\n' +
	FLAGS.map(
		(f, i) => `const int F_${f.id.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase()} = ${i};\n`
	).join('') +
	'bool flag(int bit) { return (uFlags & (1 << bit)) != 0; }\n';
