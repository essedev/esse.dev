/**
 * The city behind the window: a night city drawn in WebGL on the canvas `Workspace.astro`
 * puts in place of the wallpaper. This file decides when it runs; what it draws is in the
 * modules beside it, each with one job:
 *
 * - `index.ts`: the life of the city on a page (start, stop, pace, fallbacks). Owns no pixel.
 * - `world.ts`: the generated city, as instance buffers. Changes here change what exists.
 * - `camera.ts`: the director and its shots. `direction.ts` picks which shot is on air.
 * - `renderer.ts`: the WebGL passes, from the solids to the grade. Draws what it is given.
 * - `shaders.ts`: the GLSL of every pass. It pastes in the chunks of the two modules below.
 * - `materials.ts`: GLSL seams on the color of facades, ground and LED screens.
 * - `screens.ts`: the image the screens can show, and the GLSL seam that shows it.
 * - `environment.ts`: the look of a frame (palette, halo, fog, rain, exposure).
 * - `palettes.ts`: the palettes. `settings.ts`: the tuning values and their defaults.
 * - `flags.ts`: the switches of optional features, read by scripts and shaders.
 * - `panel.ts`, `panel.css`: the tuning panel, in dev only (key `c`).
 *
 * A feature lives in its own module behind its switch in `flags.ts`: materials in
 * `materials.ts`, real content in `screens.ts`, the camera that follows the page in
 * `direction.ts`, Milan's hour and weather in `environment.ts`.
 *
 * The city runs only where it can be itself and cost little:
 *
 * - dark theme only. In the light the wallpaper of today stays, and the live theme switch
 *   (`theme.ts` flips `data-theme`) turns the city on and off;
 * - wide screens only (`lg`). On a phone the wallpaper stays: Safari's bars sample the fixed
 *   layers, the window's layers follow `--screen-h` and friends, and a battery pays for every
 *   frame, which is a problem of its own. So `--color-bar-*` keep the wallpaper's colors;
 * - after the boot (DECISIONS #37), and in an idle moment after `load`, so it delays neither;
 * - at one device pixel per CSS pixel: the glass blurs what is behind it, the detail of a
 *   retina buffer would cost four times the pixels to be thrown away;
 * - at 60 frames a second at most, and never while the tab is hidden;
 * - only where the machine keeps up: a software renderer does not start it, and a GPU that
 *   stays under 15 frames a second over its first second and a half goes back to the wallpaper;
 * - with reduced motion (DECISIONS #25) as one frame that stands still: no camera, no
 *   traffic, no rain.
 *
 * Without WebGL2, or when a shader does not compile, nothing happens and the wallpaper stays:
 * the page marks `data-city="on"` on <html> only once a frame is drawn, and the styles that
 * depend on the city hang on that.
 */
import { createDirector } from './camera';
import { shotForPage } from './direction';
import { look } from './environment';
import { onFlags } from './flags';
import { createRenderer, type Renderer } from './renderer';
import { onTuning, tuning } from './settings';
import { buildWorld } from './world';

/** Device pixels per CSS pixel, at most. */
const MAX_DPR = 1;
/** Milliseconds between two frames, at least: a 120 Hz screen draws every other one. */
const MIN_FRAME = 1000 / 65;
/** The pace is judged on the first frames or milliseconds, whichever ends first, after the
 *  frames that compile the shaders. */
const TRIAL_FRAMES = 40;
const TRIAL_TIME = 1500;
const WARM_UP = 3;
/** The slowest mean gap between frames that stays, in ms: a 30 Hz screen with a busy page
 *  passes, a GPU that cannot draw it does not. */
const SLOWEST_GAP = 66;
/** Where the scene's time is kept between pages, so a page change does not restart the loop. */
const KEY = 'city-time';

const root = document.documentElement;
const canvas = document.querySelector<HTMLCanvasElement>('[data-city-canvas]');
const wide = matchMedia('(width >= 64rem)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

let renderer: Renderer | null = null;
let director: ReturnType<typeof createDirector> | null = null;
/** Set when the city cannot run here: it is not tried again on this page. */
let unsupported = false;
let raf = 0;
let last = 0;
let time = 0;
/** The start and the frames of the trial on the pace; null once it is passed. */
let trial: { start: number; frames: number } | null = { start: 0, frames: -WARM_UP };

function savedTime() {
	try {
		return Number(sessionStorage.getItem(KEY)) || 0;
	} catch {
		return 0;
	}
}

/** Switched on, dark theme, a wide screen, the boot over. */
const wanted = () =>
	tuning.on && root.dataset.theme !== 'light' && wide.matches && !root.dataset.boot;

function build() {
	if (!canvas) return false;
	const world = buildWorld();
	renderer = createRenderer(canvas, world);
	if (!renderer) return false;
	const aspect = renderer.aspect;
	director = createDirector(world, aspect);
	time = savedTime();
	// A lost context (the GPU process restarted, too many contexts) leaves the wallpaper.
	canvas.addEventListener('webglcontextlost', (event) => {
		event.preventDefault();
		unsupported = true;
		stop();
	});
	return true;
}

function fit() {
	if (!renderer || !canvas) return;
	const dpr = Math.min(devicePixelRatio || 1, MAX_DPR);
	renderer.resize(Math.round(canvas.clientWidth * dpr), Math.round(canvas.clientHeight * dpr));
}

function frame(now: number) {
	raf = requestAnimationFrame(frame);
	if (!renderer || !director || now - last < MIN_FRAME) return;
	if (tooSlow(now)) {
		unsupported = true;
		renderer.dispose();
		renderer = null;
		return stop();
	}
	// A long gap (a stalled tab) moves the scene by a tenth of a second, not by the gap.
	time += Math.min((now - last) / 1000, 0.1) * tuning.speed;
	last = now;
	fit();
	renderer.draw(director.frame(time, shotForPage()), time, now / 1000, look(false));
	show();
}

/** Counts the first frames; true when their pace says the GPU cannot keep up. */
function tooSlow(now: number) {
	if (!trial) return false;
	trial.frames++;
	if (trial.frames <= 0) {
		trial.start = now;
		return false;
	}
	const elapsed = now - trial.start;
	if (trial.frames < TRIAL_FRAMES && elapsed < TRIAL_TIME) return false;
	const slow = elapsed / trial.frames > SLOWEST_GAP;
	if (!slow) trial = null;
	return slow;
}

function drawStill() {
	if (!renderer || !director) return;
	fit();
	renderer.draw(director.still(shotForPage()), 0, 0, look(true));
	show();
}

function show() {
	if (!root.dataset.city) root.dataset.city = 'on';
}

function stop() {
	cancelAnimationFrame(raf);
	raf = 0;
	delete root.dataset.city;
}

/** Starts, stops or redraws the city for the page as it is now. */
function sync() {
	cancelAnimationFrame(raf);
	raf = 0;
	if (unsupported || !wanted()) return stop();
	if (!renderer && !build()) {
		unsupported = true;
		return stop();
	}
	if (reduced.matches) return drawStill();
	if (document.visibilityState !== 'visible') return;
	last = performance.now();
	// A loop that restarts (the tab shown again) starts its trial over: the pause is no gap.
	if (trial) trial = { start: last, frames: -WARM_UP };
	raf = requestAnimationFrame(frame);
}

async function start() {
	// The tuning panel, in dev only: it brings back its saved values before the first frame.
	// In a build the condition is false at compile time and the module is not there.
	if (import.meta.env.DEV) (await import('./panel')).mountPanel();
	// A value of the tuning or a switch that changes: the still frame has to be drawn again,
	// and "on" starts or stops everything.
	onTuning(sync);
	onFlags(sync);
	sync();

	new MutationObserver(sync).observe(root, {
		attributes: true,
		attributeFilter: ['data-theme', 'data-boot']
	});
	wide.addEventListener('change', sync);
	reduced.addEventListener('change', sync);
	document.addEventListener('visibilitychange', sync);
	window.addEventListener('resize', () => {
		if (reduced.matches && root.dataset.city) drawStill();
	});
	window.addEventListener('pagehide', () => {
		try {
			sessionStorage.setItem(KEY, String(time));
		} catch {
			// No storage: the loop starts over on the next page.
		}
	});
}

if (canvas) {
	const idle = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 200));
	const begin = () => idle(() => void start());
	if (document.readyState === 'complete') begin();
	else window.addEventListener('load', begin, { once: true });
}
