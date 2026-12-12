import type { APIRoute } from 'astro';
import { skyResponse } from '../../lib/milan-sky';

// Milan's hour and weather for the city behind the window (src/scripts/city/environment.ts).
// It runs on the Worker so the browser never talks to Open-Meteo and the CSP stays as it is;
// the reading is kept in the Worker's cache for a quarter of an hour. The security headers
// come from the middleware, as for every response of the Worker.
export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
	const cache = await caches.open('weather');
	const key = new URL('/api/weather', request.url).href;
	return skyResponse(cache, (url, init) => fetch(url, init), key, Math.floor(Date.now() / 1000));
};
