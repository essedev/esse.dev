/**
 * Which shot is on air. With the flag `navigation` off none is chosen and the director runs
 * its loop. With it on the camera follows the navigation: every section of the site has a
 * shot of its own, so the city behind the window says where one is. `shotForPage` names the
 * shot of the page being read and the director holds it; `onAirSince` keeps when it went on
 * air across page loads, so moving inside a section does not restart it and changing section
 * cuts.
 *
 * A shot stays for as long as its page does, however long: going back to the loop after a
 * while would take away the one thing this adds, a background that tells the place, and would
 * cut behind somebody who is reading.
 */
import navigation from '../../config/navigation.json';
import { sectionOf, type Section } from '../../lib/i18n';
import type { ShotName } from './camera';
import { flagOn } from './flags';

/** The places of the site a shot can stand for: the sections, the home and the error pages. */
export type Place = Section | 'home' | 'lost';

/**
 * The shot of each place, picked for what it shows:
 *
 * - home: the whole city and its landmark, from afar;
 * - projects: the old quarter, a street of shop signs, one per thing made;
 * - method: the industrial zone, where the work gets done;
 * - writing: between the towers at window height, rows of lit windows;
 * - now: behind a car of the traffic in flight, what is moving today;
 * - about: up along the landmark, one figure close up;
 * - agent: the crown of the landmark, its blades and beams, where the signal leaves from;
 * - changelog: the blimp, the one that carries the news around;
 * - privacy: straight down on the streets, the city seen from too far to tell anybody;
 * - an error page: the outskirts in the fog, off the map.
 *
 * No two places share a shot, so a change of place is always a cut.
 */
const SHOTS: Record<Place, ShotName> = {
	home: 'wide',
	projects: 'oldQuarter',
	method: 'industrial',
	articles: 'towers',
	now: 'chase',
	about: 'rise',
	agent: 'crown',
	changelog: 'blimp',
	privacy: 'down',
	lost: 'outskirts'
};

/** Where the shot on air and its start are kept between pages. */
const KEY = 'city-shot';

/**
 * The place a path stands for: `/it` is the home, `/it/progetti` and what is under it the
 * projects, and a path that is no page of the site is lost.
 */
export function placeOf(pathname: string): Place {
	const [lang, route] = pathname.split('/').filter(Boolean);
	if (!lang || !(lang in navigation)) return 'lost';
	if (!route) return 'home';
	return sectionOf(route, lang, navigation) ?? 'lost';
}

let place: Place | undefined;

/** The shot to hold on this page, or null for the loop. */
export function shotForPage(): ShotName | null {
	if (!flagOn('navigation')) return null;
	// The 404, the 500 and the offline page are served at any path, so the page says it: the
	// code drawn as a disturbed signal is theirs alone (ErrorPage.astro). A page does not
	// change place without a load, so it is read once.
	place ??= document.querySelector('.signal[data-text]') ? 'lost' : placeOf(location.pathname);
	return SHOTS[place];
}

/**
 * The scene time `shot` went on air at, given that it is on air at `t`: the time kept from
 * the page before when that page held the same shot, otherwise `t` itself, which is then kept
 * for the next page.
 */
export function onAirSince(shot: ShotName, t: number): number {
	try {
		const kept: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
		if (kept && typeof kept === 'object' && 'shot' in kept && 'since' in kept) {
			const { shot: name, since } = kept;
			if (name === shot && typeof since === 'number' && since <= t) return since;
		}
		sessionStorage.setItem(KEY, JSON.stringify({ shot, since: t }));
	} catch {
		// No storage: the shot enters from black on every page.
	}
	return t;
}
