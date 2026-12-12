/**
 * Milan's sky: the hour and the weather the city behind the window is lit by. The Worker
 * reads them from Open-Meteo (`skyResponse`, used by `/api/weather`), the browser turns them
 * into the conditions of a frame (`sunAt`, `conditions`, used by `scripts/city/environment.ts`).
 * Everything here is pure or takes its cache and its fetch from the caller, so it runs the
 * same on the Worker, in the browser and in the tests.
 *
 * Weather data by Open-Meteo.com (CC BY 4.0), free for non-commercial use under 10,000 calls
 * a day: the Worker's cache keeps this site at four calls an hour per Cloudflare location.
 */

/** What the Worker hands the browser: Milan's sun of today and the weather of now. */
export interface Sky {
	/** When Open-Meteo was read, in Unix seconds. */
	at: number;
	/** Today's sunrise and sunset in Milan, in Unix seconds. */
	sunrise: number;
	sunset: number;
	/** Seconds between Milan's clock and UTC. */
	offset: number;
	/** The WMO weather code. */
	code: number;
	/** Rain and snow, in millimetres an hour. */
	precipitation: number;
	/** The cloud cover, from 0 to 1. */
	cloud: number;
	/** How far one sees, in metres. */
	visibility: number;
}

/** The weather alone: what `?city-weather=` replaces. */
export type Weather = Pick<Sky, 'code' | 'precipitation' | 'cloud' | 'visibility'>;

/** Where the sun is in Milan's day. */
export interface Sun {
	/** Minutes the sun has been up, or has left before it sets; negative in the night. */
	minutes: number;
	/** Before the middle of the day. */
	morning: boolean;
	/** Milan's clock, in hours from 0 to 24. */
	hour: number;
}

/** What a frame is lit by, each from 0 to 1 unless said. */
export interface Conditions {
	/** Daylight: 0 the night, 1 from an hour after sunrise to an hour before sunset. */
	day: number;
	/** The warm light of sunrise and sunset, at its peak when the sun is on the horizon. */
	glow: number;
	/** Whether the glow is the one of dawn. */
	morning: boolean;
	/** The share of windows that are lit, against the composed night. */
	lit: number;
	rain: number;
	cloud: number;
	/** The density of the fog: 1 is ten kilometres of visibility, 2.3 a few hundred metres. */
	fog: number;
	storm: number;
}

/** The forecast for Milan's centre: the weather of now and today's sunrise and sunset. */
export const OPEN_METEO =
	'https://api.open-meteo.com/v1/forecast?latitude=45.4642&longitude=9.19' +
	'&current=weather_code,precipitation,cloud_cover,visibility&daily=sunrise,sunset' +
	'&timezone=Europe%2FRome&timeformat=unixtime&forecast_days=1';

/** Seconds a reading is served for before Open-Meteo is asked again. */
export const FRESH = 15 * 60;
/** Seconds a reading still stands in for one that cannot be had. */
export const STALE = 3 * 60 * 60;
/** Seconds before Open-Meteo is asked again after it failed. */
const RETRY = 60;

const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const smooth = (a: number, b: number, x: number) => {
	const t = clamp((x - a) / (b - a));
	return t * t * (3 - 2 * t);
};
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Whether a value read from the network or from storage is a `Sky`. */
export function isSky(value: unknown): value is Sky {
	if (!value || typeof value !== 'object') return false;
	const v = value as Record<string, unknown>;
	const fields = ['at', 'offset', 'code', 'precipitation', 'cloud', 'visibility'];
	return (
		fields.every((key) => finite(v[key])) &&
		finite(v.sunrise) &&
		finite(v.sunset) &&
		v.sunset > v.sunrise
	);
}

/** The `Sky` in an Open-Meteo answer read at `at`, or null when a field is missing. */
export function parseSky(json: unknown, at: number): Sky | null {
	const root = json as {
		utc_offset_seconds?: unknown;
		current?: Record<string, unknown>;
		daily?: { sunrise?: unknown[]; sunset?: unknown[] };
	} | null;
	const current = root?.current;
	if (!current) return null;
	// `precipitation` is the sum over the interval before the reading, a quarter of an hour.
	const interval = finite(current.interval) && current.interval > 0 ? current.interval : 900;
	const sky = {
		at,
		sunrise: root.daily?.sunrise?.[0],
		sunset: root.daily?.sunset?.[0],
		offset: root.utc_offset_seconds,
		code: current.weather_code,
		precipitation: finite(current.precipitation)
			? (current.precipitation * 3600) / interval
			: undefined,
		cloud: finite(current.cloud_cover) ? clamp(current.cloud_cover / 100) : undefined,
		visibility: current.visibility
	};
	return isSky(sky) ? sky : null;
}

/** Where the sun is at `now` (Unix seconds), on the sunrise and sunset of `sky`. */
export function sunAt(sky: Sky, now: number): Sun {
	// Measured from the middle of the day and wrapped to a day, so a reading of yesterday
	// still tells night from day after midnight.
	const noon = (sky.sunrise + sky.sunset) / 2;
	const fromNoon = ((((now - noon + 43200) % 86400) + 86400) % 86400) - 43200;
	const local = (((now + sky.offset) % 86400) + 86400) % 86400;
	return {
		minutes: ((sky.sunset - sky.sunrise) / 2 - Math.abs(fromNoon)) / 60,
		morning: fromNoon < 0,
		hour: local / 3600
	};
}

/** What a frame is lit by under that sun and that weather. */
export function conditions(sun: Sun, weather: Weather): Conditions {
	const { code } = weather;
	const day = smooth(-30, 60, sun.minutes);
	const snow = (code >= 71 && code <= 77) || code === 85 || code === 86;
	const wet = (code >= 51 && code <= 67) || (code >= 80 && code <= 82);
	const storm = code >= 95 ? 1 : 0;
	// No snow is drawn: it thickens the air and leaves the rain off.
	let rain = 0;
	if (!snow) {
		if (weather.precipitation > 0) rain = clamp(0.2 + 0.8 * Math.sqrt(weather.precipitation / 10));
		else if (wet) rain = 0.2;
		if (storm) rain = Math.max(rain, 0.75);
	}
	let fog = clamp(1 + 0.4 * Math.log2(10000 / Math.max(weather.visibility, 50)), 0.8, 2.3);
	if (code === 45 || code === 48) fog = Math.max(fog, 1.9);
	if (snow) fog = Math.max(fog, 1.5);
	fog = Math.min(fog + 0.25 * rain, 2.4);
	const cloud = Math.max(clamp(weather.cloud), rain > 0 ? 0.7 : 0, storm);

	// The night empties the windows from half past ten to two, and they come back from half
	// past five. By day the offices keep some on, more of them the darker the weather is.
	const late = sun.hour >= 12 ? sun.hour : sun.hour + 24;
	const asleep = smooth(22.5, 26, late) * (1 - smooth(29.5, 31.5, late));
	const nightLit = 1 - 0.55 * asleep;
	const dayLit = clamp(0.25 + 0.25 * cloud + 0.2 * (fog - 1));
	return {
		day,
		glow: Math.exp(-(((sun.minutes - 5) / 35) ** 2)),
		morning: sun.morning,
		lit: nightLit + (dayLit - nightLit) * day,
		rain,
		cloud,
		fog,
		storm
	};
}

/** The part of the Cache API the endpoint uses, so a test can stand in for it. */
export interface SkyCache {
	match(key: string): Promise<Response | undefined>;
	put(key: string, response: Response): Promise<void>;
}

/**
 * The answer of `/api/weather`: the reading in `cache` while it is fresh, else a new one from
 * Open-Meteo, else the old one while it stands, else 204 and the city keeps its own night.
 * Never an error status: the browser would write it in the console. `key` is the URL the
 * reading is cached under.
 */
export async function skyResponse(
	cache: SkyCache,
	read: (url: string, init: { signal: AbortSignal }) => Promise<Response>,
	key: string,
	now: number
): Promise<Response> {
	const answer = (sky: Sky, maxAge: number) =>
		Response.json(sky, {
			headers: { 'Cache-Control': `public, max-age=${Math.max(Math.round(maxAge), RETRY)}` }
		});
	const hit = await cache.match(key);
	const saved: unknown = hit ? await hit.json().catch(() => null) : null;
	const old = isSky(saved) ? saved : null;
	if (old && now - old.at < FRESH) return answer(old, FRESH - (now - old.at));

	// A failure is remembered for a minute: an outage does not turn every visit into a call.
	const failed = `${key}?failed`;
	if (!(await cache.match(failed))) {
		let sky: Sky | null = null;
		try {
			const response = await read(OPEN_METEO, { signal: AbortSignal.timeout(4000) });
			if (response.ok) sky = parseSky(await response.json(), now);
		} catch {
			// Unreachable, slow or not JSON: the fallback below answers.
		}
		if (sky) {
			await cache.put(
				key,
				Response.json(sky, { headers: { 'Cache-Control': `public, max-age=${STALE}` } })
			);
			return answer(sky, FRESH);
		}
		await cache.put(
			failed,
			new Response('failed', { headers: { 'Cache-Control': `public, max-age=${RETRY}` } })
		);
	}
	if (old && now - old.at < STALE) return answer(old, RETRY);
	return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}
