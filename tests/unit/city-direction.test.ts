import { afterEach, describe, expect, it, vi } from 'vitest';
import { onAirSince, placeOf } from '../../src/scripts/city/direction';

describe('placeOf', () => {
	it('reads the home, a section and what is under it, in each language', () => {
		expect(placeOf('/it')).toBe('home');
		expect(placeOf('/en/')).toBe('home');
		expect(placeOf('/it/progetti')).toBe('projects');
		expect(placeOf('/it/progetti/relay')).toBe('projects');
		expect(placeOf('/en/writing/some-article')).toBe('articles');
		expect(placeOf('/it/chi-sono')).toBe('about');
	});

	it('is lost on a route of another language, an unknown language and no path', () => {
		expect(placeOf('/en/progetti')).toBe('lost');
		expect(placeOf('/xx/projects')).toBe('lost');
		expect(placeOf('/404')).toBe('lost');
		expect(placeOf('/')).toBe('lost');
	});
});

describe('onAirSince', () => {
	afterEach(() => vi.unstubAllGlobals());

	function storage() {
		const kept = new Map<string, string>();
		vi.stubGlobal('sessionStorage', {
			getItem: (key: string) => kept.get(key) ?? null,
			setItem: (key: string, value: string) => void kept.set(key, value)
		});
	}

	it('keeps the start of a shot across pages and restarts it on another shot', () => {
		storage();
		expect(onAirSince('oldQuarter', 10)).toBe(10);
		expect(onAirSince('oldQuarter', 25)).toBe(10);
		expect(onAirSince('wide', 30)).toBe(30);
		expect(onAirSince('oldQuarter', 40)).toBe(40);
	});

	it('starts over when the kept start is ahead of the scene time', () => {
		storage();
		onAirSince('crown', 100);
		expect(onAirSince('crown', 5)).toBe(5);
	});

	it('starts at the given time without storage', () => {
		expect(onAirSince('wide', 7)).toBe(7);
	});
});
