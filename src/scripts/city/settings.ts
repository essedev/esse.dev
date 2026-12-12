/**
 * The city's tuning: the values a visitor gets (DEFAULTS) and the live copy the engine reads
 * on every frame. Only the tuning panel changes the live copy, and the panel exists only in
 * dev: in production these are constants.
 */
import type { PaletteName } from './palettes';

export interface Tuning {
	/** The city drawn at all. */
	on: boolean;
	/** The pace of camera and traffic: 1 is the pace the shots were composed at. */
	speed: number;
	/** The halo around the lights. */
	bloom: number;
	/** The density of the fog: 1 is the composed one. */
	fog: number;
	/** 0 dry, 1 pouring. */
	rain: number;
	/** The exposure of the grade: the lever on how bright the city is behind the text. */
	exposure: number;
	palette: PaletteName;
}

export const DEFAULTS: Readonly<Tuning> = {
	on: true,
	speed: 0.5,
	bloom: 0.8,
	fog: 1,
	rain: 0.35,
	exposure: 1.6,
	palette: 'neon'
};

/** The live values. */
export const tuning: Tuning = { ...DEFAULTS };

const listeners = new Set<() => void>();

/** Changes some values and tells who listens. */
export function setTuning(values: Partial<Tuning>) {
	Object.assign(tuning, values);
	for (const listener of listeners) listener();
}

/** Calls `listener` whenever a value changes. */
export function onTuning(listener: () => void) {
	listeners.add(listener);
}
