/**
 * The look of a frame: palette, halo, fog, rain, exposure, how many windows are lit and how
 * much cloud is in the sky. With the flag `weather` off it is the tuning as it is: the night
 * the city was composed in. With it on, the tuning gets bent to Milan's sky, and nothing else
 * in the engine needs to know:
 *
 * - Milan's hour, not the visitor's, moves the scene between night, dawn, day and dusk: the
 *   colors of sky and fog, the exposure, the lamps, how many windows are lit;
 * - the weather sets the rain (how hard), the clouds (how much sky they cover) and the fog
 *   (how far one sees). A storm darkens the day and flashes now and then.
 *
 * The day is an overcast one, dim and hazy, with the lights low rather than off. The scene
 * has no sun to cast light and shadow, and it sits behind the glass of a dark theme: a bright
 * sky would flatten the buildings and wash the text out. So a clear day gets a bluer zenith
 * and thinner air, never a bright sky. Every color is derived from the palette in use, which
 * keeps its character at any hour.
 *
 * The data come from `/api/weather` (the Worker reads Open-Meteo, see `lib/milan-sky.ts`),
 * asked again every quarter of an hour and kept in sessionStorage between pages. Without an
 * answer the look is the composed night. A change glides over a few seconds, never a jump;
 * only the first frame of a page starts where the sky already is. The still frame of reduced
 * motion does not change: it stays the composed night.
 *
 * To try an hour or a weather without waiting for it, with the flag on:
 * `?city-time=night|dawn|day|dusk` and `?city-weather=clear|clouds|rain|fog|storm`.
 * Each replaces its half of the real data, on that page only.
 */
import {
	conditions,
	FRESH,
	isSky,
	STALE,
	sunAt,
	type Conditions,
	type Sky,
	type Sun,
	type Weather
} from '../../lib/milan-sky';
import { flagOn } from './flags';
import { PALETTES, type Palette } from './palettes';
import { tuning } from './settings';

export interface Look {
	palette: Palette;
	bloom: number;
	fog: number;
	rain: number;
	exposure: number;
	/** The share of windows lit, against the composed night: 1 is all of them. */
	lit: number;
	/** How much of the sky the clouds cover, from 0 to 1: 0.5 is the composed sky. */
	cloud: number;
}

type Rgb = number[];

/** Where the last reading is kept between pages. */
const KEY = 'city-sky';
/** Seconds a change of look takes to get two thirds of the way. */
const GLIDE = 1.6;

const SUNS: Record<string, Sun> = {
	night: { minutes: -300, morning: false, hour: 21.5 },
	dawn: { minutes: 8, morning: true, hour: 7 },
	day: { minutes: 300, morning: false, hour: 13 },
	dusk: { minutes: 8, morning: false, hour: 18.5 }
};
const WEATHERS: Record<string, Weather> = {
	clear: { code: 0, precipitation: 0, cloud: 0.05, visibility: 30000 },
	clouds: { code: 3, precipitation: 0, cloud: 1, visibility: 12000 },
	rain: { code: 63, precipitation: 3, cloud: 0.95, visibility: 7000 },
	fog: { code: 45, precipitation: 0, cloud: 1, visibility: 250 },
	storm: { code: 95, precipitation: 14, cloud: 1, visibility: 4000 }
};

const params = new URLSearchParams(location.search);
const forcedSun = SUNS[params.get('city-time') ?? ''];
const forcedWeather = WEATHERS[params.get('city-weather') ?? ''];

let sky = stored();
/** When the endpoint was last asked, in ms: a reading kept from the page before counts. */
let asked = sky ? sky.at * 1000 : 0;
/** The look on its way to the one the sky asks for; null while the tuning is drawn as it is. */
let eased: Look | null = null;
let easedAt = 0;
/** Whether this page has drawn the plain tuning: then the sky glides in instead of starting there. */
let drawnPlain = false;
/** When the flag went off with a glide still to finish, in ms. */
let offSince = 0;

function stored(): Sky | null {
	try {
		const saved: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
		return isSky(saved) ? saved : null;
	} catch {
		return null;
	}
}

/** Asks the Worker for Milan's sky, at most once every quarter of an hour. */
function refresh() {
	if (Date.now() - asked < FRESH * 1000) return;
	asked = Date.now();
	fetch('/api/weather')
		.then((response) => (response.status === 200 ? response.json() : null))
		.then((value: unknown) => {
			if (!isSky(value)) return;
			sky = value;
			try {
				sessionStorage.setItem(KEY, JSON.stringify(value));
			} catch {
				// No storage: the next page asks again.
			}
		})
		.catch(() => {
			// Offline or not JSON: the reading of before stands while it can, then the night.
		});
}

/** The conditions of now, or null when neither the sky nor the URL says anything. */
function current(): Conditions | null {
	const now = Date.now() / 1000;
	const real = sky && now - sky.at < STALE ? sky : null;
	const sun = forcedSun ?? (real && sunAt(real, now));
	const weather = forcedWeather ?? real;
	if (!sun && !weather) return null;
	const found = conditions(sun ?? SUNS.night, weather ?? WEATHERS.clouds);
	// A forced hour with no weather to go with it keeps the composed air and rain.
	if (!weather) Object.assign(found, { cloud: 0.5, fog: 1, rain: tuning.rain });
	return found;
}

const luma = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const scale = (c: Rgb, k: number) => c.map((v) => v * k);
const mix = (a: Rgb, b: Rgb, k: number) => a.map((v, i) => v + (b[i] - v) * k);
/** A color at a given brightness, keeping its hue. */
const lit = (c: Rgb, to: number) => scale(c, to / Math.max(luma(c), 1e-4));
const smooth = (a: number, b: number, x: number) => {
	const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
};

/** The tuning as it is. */
function plain(): Look {
	return {
		palette: PALETTES[tuning.palette],
		bloom: tuning.bloom,
		fog: tuning.fog,
		rain: tuning.rain,
		exposure: tuning.exposure,
		lit: 1,
		cloud: 0.5
	};
}

/** The tuning bent to the conditions: the palette's own colors, relit. */
function under(c: Conditions): Look {
	const p = PALETTES[tuning.palette];
	const d = c.day;
	// Clouds hide the sun on the horizon.
	const g = c.glow * (1 - 0.6 * c.cloud);
	// The palette's air, pulled towards an overcast grey by day and a warm horizon at the
	// ends of it: pink at dawn, orange at dusk.
	const air = lit(p.fog, 1);
	const grey = lit(mix(air, [0.86, 0.93, 1], 0.85), 1);
	const warm = lit(mix(air, c.morning ? [1, 0.5, 0.5] : [1, 0.46, 0.22], 0.88), 1);
	const gloom = 1 - 0.3 * c.storm - 0.12 * c.rain;
	const dayFog = scale(grey, (0.32 + 0.04 * (1 - c.cloud)) * gloom);
	const dayZenith = mix(
		scale(lit(mix(air, [0.45, 0.66, 1], 0.7), 1), 0.2),
		scale(grey, 0.3 * gloom),
		c.cloud
	);
	// At night the clouds send the city's light back, a clear sky lets it go.
	const nightFog = scale(p.fog, 0.8 + 0.4 * c.cloud);
	const nightZenith = scale(p.zenith, 0.7 + 0.6 * c.cloud);
	const fog = mix(mix(nightFog, dayFog, d), scale(warm, 0.2), g * 0.85);
	const zenith = mix(mix(nightZenith, dayZenith, d), scale(air, 0.035), g * 0.6);

	// Lamps go off with the daylight, the rest only dims: under a grey sky windows, signs and
	// headlights stay on.
	// The shaders light a wall by its own color times the lamp's: a wall made lighter for the
	// day takes that much less lamp, or the streets burn out at dusk.
	const daylit = 1 + 2.2 * d;
	const lamps = (1 - 0.9 * smooth(0.3, 0.85, d)) / daylit;
	const signs = 1 - 0.4 * d;
	const palette: Palette = {
		...p,
		fog,
		zenith,
		// The walls take the daylight, towards the grey of the air.
		wall: mix(scale(p.wall, daylit), scale(grey, luma(p.wall) * (daylit + 0.2)), 0.5 * d),
		winA: scale(p.winA, 1 - 0.35 * d),
		winB: scale(p.winB, 1 - 0.35 * d),
		sign: [scale(p.sign[0], signs), scale(p.sign[1], signs), scale(p.sign[2], signs)],
		lamp: scale(p.lamp, lamps),
		head: scale(p.head, 1 - 0.25 * d),
		tail: scale(p.tail, 1 - 0.25 * d),
		crown: scale(p.crown, 1 - 0.45 * d)
	};
	return {
		palette,
		bloom: tuning.bloom * (1 - 0.3 * d),
		fog: tuning.fog * c.fog * (1 + 0.2 * d),
		rain: c.rain,
		exposure: tuning.exposure * (1 - 0.15 * d) * (1 - 0.1 * c.storm),
		lit: c.lit,
		cloud: c.cloud
	};
}

/** Every number of `a` moved towards `b` by `k`, whatever the shape they share. */
function blend<T>(a: T, b: T, k: number): T {
	if (typeof a === 'number') return (a + ((b as number) - a) * k) as T;
	if (Array.isArray(a)) return a.map((v, i) => blend(v, (b as unknown[])[i], k)) as T;
	const from = a as Record<string, unknown>;
	const to = b as Record<string, unknown>;
	const out: Record<string, unknown> = {};
	for (const key in from) out[key] = blend(from[key], to[key], k);
	return out as T;
}

/** Lightning: a brief double flash every so often, as a factor on the exposure. */
function flash(seconds: number) {
	const slot = Math.floor(seconds / 6);
	const h = Math.abs(Math.sin(slot * 91.7) * 43758.5453) % 1;
	if (h > 0.5) return 1;
	const x = seconds - slot * 6 - h * 8;
	if (x < 0 || x > 0.6) return 1;
	return 1 + 0.45 * Math.exp(-x * 8) * (0.6 + 0.4 * Math.cos(x * 50));
}

/** The look of the frame being drawn. `still` is the frame of reduced motion: no rain. */
export function look(still: boolean): Look {
	const base = plain();
	if (still) {
		eased = null;
		return { ...base, rain: 0 };
	}
	const on = flagOn('weather');
	if (!on && !eased) {
		drawnPlain = true;
		return base;
	}
	const now = performance.now();
	let found: Conditions | null = null;
	if (on) {
		offSince = 0;
		refresh();
		found = current();
	} else {
		offSince ||= now;
	}
	const target = found ? under(found) : base;
	if (!eased) eased = drawnPlain ? base : target;
	else eased = blend(eased, target, 1 - Math.exp(-(now - easedAt) / 1000 / GLIDE));
	easedAt = now;
	// Switched off: once the glide back is over, the tuning is drawn as it is again.
	if (!on && now - offSince > GLIDE * 6000) {
		eased = null;
		drawnPlain = true;
		return base;
	}
	const storm = found?.storm ?? 0;
	return storm > 0 ? { ...eased, exposure: eased.exposure * flash(now / 1000) } : eased;
}
