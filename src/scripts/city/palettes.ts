/** The city's palettes, in linear RGB: the fog, the walls, the lights, the grade. */
export interface Palette {
	fog: number[];
	zenith: number[];
	wall: number[];
	/** The two colors of lit windows. */
	winA: number[];
	winB: number[];
	/** The three colors of signs and screens. */
	sign: [number[], number[], number[]];
	lamp: number[];
	head: number[];
	tail: number[];
	blink: number[];
	crown: number[];
	/** The tints of the grade: one for the shadows, one for the highlights. */
	shadow: number[];
	high: number[];
}

export const PALETTES = {
	/** Cyan, magenta and violet signs on a blue night. */
	neon: {
		fog: [0.06, 0.07, 0.17],
		zenith: [0.004, 0.005, 0.014],
		wall: [0.036, 0.04, 0.066],
		winA: [1.0, 0.72, 0.42],
		winB: [0.5, 0.78, 1.0],
		sign: [
			[0.15, 1.0, 0.95],
			[1.0, 0.18, 0.65],
			[0.72, 0.5, 1.0]
		],
		lamp: [1.0, 0.5, 0.22],
		head: [1.0, 0.95, 0.85],
		tail: [1.0, 0.12, 0.18],
		blink: [1.0, 0.1, 0.1],
		crown: [0.55, 0.95, 1.0],
		shadow: [0.86, 0.96, 1.14],
		high: [1.06, 1.0, 0.95]
	},
	/** Sodium light: orange fog, amber signs. */
	amber: {
		fog: [0.17, 0.085, 0.04],
		zenith: [0.008, 0.006, 0.007],
		wall: [0.055, 0.042, 0.034],
		winA: [1.0, 0.66, 0.3],
		winB: [1.0, 0.85, 0.6],
		sign: [
			[1.0, 0.55, 0.1],
			[1.0, 0.25, 0.08],
			[1.0, 0.8, 0.35]
		],
		lamp: [1.0, 0.52, 0.16],
		head: [1.0, 0.9, 0.7],
		tail: [1.0, 0.2, 0.08],
		blink: [1.0, 0.18, 0.06],
		crown: [1.0, 0.82, 0.48],
		shadow: [0.88, 1.0, 1.12],
		high: [1.07, 1.0, 0.92]
	},
	/** The site's accent: every light a shade of its violet. */
	accent: {
		fog: [0.1, 0.072, 0.2],
		zenith: [0.005, 0.005, 0.014],
		wall: [0.04, 0.038, 0.074],
		winA: [0.71, 0.61, 1.0],
		winB: [1.0, 0.88, 0.8],
		sign: [
			[0.71, 0.61, 1.0],
			[0.55, 0.45, 1.0],
			[0.95, 0.92, 1.0]
		],
		lamp: [0.62, 0.52, 1.0],
		head: [0.94, 0.93, 1.0],
		tail: [0.6, 0.45, 1.0],
		blink: [0.85, 0.7, 1.0],
		crown: [0.71, 0.61, 1.0],
		shadow: [0.97, 0.92, 1.1],
		high: [1.03, 1.0, 1.03]
	}
} satisfies Record<string, Palette>;

export type PaletteName = keyof typeof PALETTES;
