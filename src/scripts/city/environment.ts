/**
 * The look of a frame: palette, halo, fog, rain, exposure. Today it is the tuning as it is.
 * This is the seam for the hour and the weather (flag `weather`): with it on, `look` is where
 * the tuning gets bent to Milan's sky, and nothing else in the engine needs to know.
 */
import { PALETTES, type Palette } from './palettes';
import { tuning } from './settings';

export interface Look {
	palette: Palette;
	bloom: number;
	fog: number;
	rain: number;
	exposure: number;
}

/** The look of the frame being drawn. `still` is the frame of reduced motion: no rain. */
export function look(still: boolean): Look {
	return {
		palette: PALETTES[tuning.palette],
		bloom: tuning.bloom,
		fog: tuning.fog,
		rain: still ? 0 : tuning.rain,
		exposure: tuning.exposure
	};
}
