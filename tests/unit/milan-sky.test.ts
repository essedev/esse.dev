import { describe, expect, it } from 'vitest';
import {
	conditions,
	FRESH,
	parseSky,
	skyResponse,
	STALE,
	sunAt,
	type Sky,
	type SkyCache,
	type Weather
} from '../../src/lib/milan-sky';

// A December day in Milan, as Open-Meteo answers it: sunrise 07:53, sunset 16:39 (UTC+1).
const SUNRISE = 1797058421;
const SUNSET = 1797089998;
const answer = (current: Record<string, unknown> = {}) => ({
	utc_offset_seconds: 3600,
	current: {
		time: 1797069600,
		interval: 900,
		weather_code: 61,
		precipitation: 0.5,
		cloud_cover: 80,
		visibility: 3340,
		...current
	},
	daily: { time: [1797030000], sunrise: [SUNRISE], sunset: [SUNSET] }
});
const sky = (patch: Partial<Sky> = {}): Sky => ({ ...parseSky(answer(), 1000)!, ...patch });
const CLEAR: Weather = { code: 0, precipitation: 0, cloud: 0, visibility: 30000 };

/** A cache that expires nothing: the endpoint's own checks on `at` are what is tested. */
function fakeCache(): SkyCache & { entries: Map<string, Response> } {
	const entries = new Map<string, Response>();
	return {
		entries,
		match: async (key) => entries.get(key)?.clone(),
		put: async (key, response) => void entries.set(key, response)
	};
}
const KEY = 'https://example.test/api/weather';
const upstream = (body: unknown, status = 200) => {
	const calls: string[] = [];
	const read = async (url: string) => {
		calls.push(url);
		return Response.json(body, { status });
	};
	return { calls, read };
};

describe('parseSky', () => {
	it('reads the fields, with the rain per hour and the cover from 0 to 1', () => {
		expect(parseSky(answer(), 1000)).toEqual({
			at: 1000,
			sunrise: SUNRISE,
			sunset: SUNSET,
			offset: 3600,
			code: 61,
			precipitation: 2,
			cloud: 0.8,
			visibility: 3340
		});
	});

	it('refuses an answer with a field missing or not a number', () => {
		expect(parseSky(answer({ visibility: null }), 1000)).toBeNull();
		expect(parseSky({ ...answer(), daily: {} }, 1000)).toBeNull();
		expect(parseSky({ error: true, reason: 'bad' }, 1000)).toBeNull();
		expect(parseSky(null, 1000)).toBeNull();
	});
});

describe('sunAt', () => {
	it('counts the minutes from sunrise and to sunset, negative at night', () => {
		expect(sunAt(sky(), SUNRISE + 600)).toMatchObject({ minutes: 10, morning: true });
		expect(sunAt(sky(), SUNSET - 600)).toMatchObject({ minutes: 10, morning: false });
		expect(sunAt(sky(), SUNSET + 3600).minutes).toBeCloseTo(-60);
	});

	it("tells Milan's hour, whatever the clock of who asks", () => {
		expect(sunAt(sky(), SUNRISE).hour).toBeCloseTo(7.89, 1);
	});

	it('still knows night from day with the sunrise of the day before', () => {
		expect(sunAt(sky(), SUNRISE + 86400 - 3600).minutes).toBeCloseTo(-60);
		expect(sunAt(sky(), SUNRISE + 86400 + 7200).minutes).toBeCloseTo(120);
	});
});

describe('conditions', () => {
	const at = (minutes: number, hour: number, morning = false) => ({ minutes, hour, morning });

	it('goes from night to day through a glow at its peak on the horizon', () => {
		expect(conditions(at(-120, 20), CLEAR)).toMatchObject({ day: 0, lit: 1 });
		expect(conditions(at(-120, 20), CLEAR).glow).toBeLessThan(0.01);
		expect(conditions(at(5, 17), CLEAR).glow).toBe(1);
		expect(conditions(at(240, 12), CLEAR).day).toBe(1);
		expect(conditions(at(240, 12), CLEAR).glow).toBeLessThan(0.01);
	});

	it('changes by small steps around sunrise', () => {
		for (let m = -60; m < 120; m++) {
			const a = conditions(at(m, 7, true), CLEAR);
			const b = conditions(at(m + 1, 7, true), CLEAR);
			expect(Math.abs(a.day - b.day)).toBeLessThan(0.03);
			expect(Math.abs(a.glow - b.glow)).toBeLessThan(0.03);
		}
	});

	it('empties the windows late at night and dims them by day', () => {
		expect(conditions(at(-400, 3.5, true), CLEAR).lit).toBeCloseTo(0.45);
		expect(conditions(at(300, 13), CLEAR).lit).toBeLessThan(0.4);
	});

	it('makes rain from the millimetres, and clouds with it', () => {
		const dry = conditions(at(-120, 20), CLEAR);
		const light = conditions(at(-120, 20), { ...CLEAR, code: 61, precipitation: 0.5 });
		const heavy = conditions(at(-120, 20), { ...CLEAR, code: 65, precipitation: 12 });
		expect(dry.rain).toBe(0);
		expect(light.rain).toBeGreaterThan(0.2);
		expect(heavy.rain).toBe(1);
		expect(light.cloud).toBeGreaterThanOrEqual(0.7);
	});

	it('thickens the fog as one sees less far, and draws no rain for snow', () => {
		const near = conditions(at(-120, 20), { ...CLEAR, code: 45, visibility: 200 });
		expect(conditions(at(-120, 20), { ...CLEAR, visibility: 10000 }).fog).toBeCloseTo(1);
		expect(near.fog).toBeGreaterThan(2);
		const snow = conditions(at(-120, 20), { ...CLEAR, code: 73, precipitation: 2 });
		expect(snow.rain).toBe(0);
		expect(snow.fog).toBeGreaterThanOrEqual(1.5);
	});

	it('knows a storm', () => {
		const storm = conditions(at(-120, 20), { ...CLEAR, code: 95 });
		expect(storm).toMatchObject({ storm: 1, cloud: 1 });
		expect(storm.rain).toBeGreaterThanOrEqual(0.75);
	});
});

describe('skyResponse', () => {
	it('reads Open-Meteo once and answers from the cache while the reading is fresh', async () => {
		const cache = fakeCache();
		const { calls, read } = upstream(answer());
		const first = await skyResponse(cache, read, KEY, 5000);
		const second = await skyResponse(cache, read, KEY, 5000 + FRESH - 60);
		expect(first.status).toBe(200);
		expect(await first.json()).toMatchObject({ at: 5000, code: 61 });
		expect(first.headers.get('cache-control')).toBe(`public, max-age=${FRESH}`);
		expect(await second.json()).toMatchObject({ at: 5000 });
		expect(second.headers.get('cache-control')).toBe('public, max-age=60');
		expect(calls).toHaveLength(1);
	});

	it('asks again once the reading is old', async () => {
		const cache = fakeCache();
		const { calls, read } = upstream(answer());
		await skyResponse(cache, read, KEY, 5000);
		const later = await skyResponse(cache, read, KEY, 5000 + FRESH + 1);
		expect(await later.json()).toMatchObject({ at: 5000 + FRESH + 1 });
		expect(calls).toHaveLength(2);
	});

	it('answers 204 when Open-Meteo is down and nothing is kept, and waits before retrying', async () => {
		const cache = fakeCache();
		let calls = 0;
		const down = async () => {
			calls++;
			throw new TypeError('fetch failed');
		};
		const first = await skyResponse(cache, down, KEY, 5000);
		const second = await skyResponse(cache, down, KEY, 5010);
		expect(first.status).toBe(204);
		expect(first.headers.get('cache-control')).toBe('no-store');
		expect(second.status).toBe(204);
		expect(calls).toBe(1);
	});

	it('answers 204 on an error status or an answer it cannot read', async () => {
		expect((await skyResponse(fakeCache(), upstream({}, 500).read, KEY, 5000)).status).toBe(204);
		expect((await skyResponse(fakeCache(), upstream({ current: {} }).read, KEY, 5000)).status).toBe(
			204
		);
	});

	it('keeps serving the old reading while it stands, then gives up', async () => {
		const cache = fakeCache();
		await skyResponse(cache, upstream(answer()).read, KEY, 5000);
		const down = upstream({}, 503).read;
		const stale = await skyResponse(cache, down, KEY, 5000 + FRESH + 100);
		expect(stale.status).toBe(200);
		expect(await stale.json()).toMatchObject({ at: 5000 });
		cache.entries.delete(`${KEY}?failed`);
		expect((await skyResponse(cache, down, KEY, 5000 + STALE + 1)).status).toBe(204);
	});
});
