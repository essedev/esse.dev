/**
 * What the screens show. With the flag `content` off the shader draws its own programs and
 * nothing here runs. With it on, the screens show the site: the showcase projects by logo and
 * name, the latest changelog entry on the blimps, the site's name. The city is the site
 * showing its work, yet they stay screens of a city: tickers and cards of LEDs, and one
 * program in three is still the abstract one.
 *
 * The data comes from `/city/screens.json` (src/pages/city/screens.json.ts), fetched the first
 * time the flag is on. It is drawn once on a 2D canvas, in Departure Mono, into an atlas where
 * a texel is one LED: `screenSource` hands it to the renderer, which uploads it to `uContent`
 * when `version` changes. Everything that moves (the scroll of a ticker, the project a card
 * is on) is computed by SCREEN_CONTENT from the scene's time, so the atlas is uploaded once
 * per page and no frame pays for it.
 *
 * The atlas, from the top: one texel of numbers for the shader (how many projects, how long
 * the tickers), a row of cards (a project each: logo over name), the projects' ticker and the
 * changelog's ticker (each wrapped over up to three rows), the page for a blimp's belly.
 * Text is drawn in red, green and blue, which the shader reads as how much of the screen's
 * three colors a LED takes, so the words follow the palette; a logo keeps its own colors, and
 * the alpha tells the two apart.
 */
import { flagOn, onFlags } from './flags';

/** The image for `uContent`, or null while there is none. Bump `version` to upload it again. */
export interface ScreenSource {
	image: TexImageSource | null;
	version: number;
}

export const screenSource: ScreenSource = { image: null, version: 0 };

/** What the screens of one language show. */
export interface ScreenContent {
	/** The site's name, as its host. */
	site: string;
	/** The names of the sections the screens announce. */
	labels: { projects: string; changelog: string };
	/** The showcase, in its order. `logo` is the URL of the dark theme's logo. */
	projects: { name: string; logo?: string }[];
	/** The latest changelog entry. */
	changelog?: { date: string; title: string };
}

/** The screens' content by language code: the shape of `/city/screens.json`. */
export type ScreenData = Record<string, ScreenContent>;

/** The atlas, in texels: one texel is one LED. */
const ATLAS_W = 1024;
/** The height of a card and of a ticker row, and the rows of LEDs on a screen. */
const BAND = 42;
const CARD_W = 128;
/** A card per project, at most: a row of the atlas. */
const CARDS = ATLAS_W / CARD_W;
/** Rows of the atlas a ticker can wrap over. */
const TICKER_ROWS = 3;
/** Ticker lengths are stored in these units, to fit a byte. */
const UNIT = 16;
const CARDS_Y = 2;
const PROJECTS_Y = CARDS_Y + BAND;
const CHANGELOG_Y = PROJECTS_Y + TICKER_ROWS * BAND;
const BELLY_Y = CHANGELOG_Y + TICKER_ROWS * BAND;
const BELLY_W = 76;
/** The page under a blimp: lines of ten characters, this many at most, this many LEDs apart. */
const BELLY_LINES = 16;
const LINE = 13;
const ATLAS_H = BELLY_Y + BELLY_LINES * LINE + 2;

/**
 * Departure Mono is drawn on a grid at 11 px: one font pixel per LED, or two on a ticker. The
 * family is the one the page loads it under, a name the Fonts API generates.
 */
const fontFamily = () =>
	getComputedStyle(document.documentElement).getPropertyValue('--font-departure') || 'monospace';
const FONT_PX = 11;
const CHAR_W = 7;
/** How much of the screen's first, second and third color a text takes. */
const FIRST = '#f00';
const SECOND = '#0f0';
const THIRD = '#00f';
const WHITE = '#aaa';

type Segment = { text: string; color: string } | { logo: HTMLImageElement };
type Rect = [x: number, y: number, w: number, h: number];

/**
 * Breaks a text into lines of `max` characters at most, at spaces and after hyphens. A word
 * longer than a line is cut where the line ends.
 */
function wrap(text: string, max: number): string[] {
	const lines: string[] = [];
	let line = '';
	for (const word of text.split(/(?<=[\s-])/)) {
		if (line && (line + word).trimEnd().length > max) {
			lines.push(line.trimEnd());
			line = '';
		}
		line += word;
		while (line.trimEnd().length > max) {
			lines.push(line.slice(0, max));
			line = line.slice(max);
		}
	}
	if (line.trim()) lines.push(line.trimEnd());
	return lines;
}

/** Draws the atlas for one language. `logos` are the projects' logos, in their order. */
function drawAtlas(
	content: ScreenContent,
	logos: (HTMLImageElement | null)[],
	family: string
): ImageData | null {
	const canvas = document.createElement('canvas');
	canvas.width = ATLAS_W;
	canvas.height = ATLAS_H;
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) return null;
	ctx.fillStyle = '#000';
	ctx.fillRect(0, 0, ATLAS_W, ATLAS_H);
	ctx.textBaseline = 'alphabetic';
	const logoRects: Rect[] = [];
	const font = (scale: number) => (ctx.font = `${FONT_PX * scale}px ${family}`);
	const logo = (image: HTMLImageElement, x: number, y: number, size: number) => {
		ctx.drawImage(image, x, y, size, size);
		logoRects.push([x, y, size, size]);
	};
	const centered = (text: string, color: string, cx: number, baseline: number) => {
		ctx.fillStyle = color;
		ctx.fillText(text, Math.round(cx - ctx.measureText(text).width / 2), baseline);
	};

	// The cards: the logo over the name, or a smaller logo over a name of two lines.
	const projects = content.projects.slice(0, CARDS);
	font(1);
	projects.forEach((project, i) => {
		const cx = i * CARD_W + CARD_W / 2;
		const image = logos[i];
		// 13 characters: what the narrowest screens show of a card.
		const lines = wrap(project.name, 13).slice(0, 2);
		const size = lines.length > 1 ? 16 : 24;
		if (image) logo(image, cx - size / 2, CARDS_Y + (lines.length > 1 ? 1 : 3), size);
		lines.forEach((line, k) =>
			centered(line, WHITE, cx, CARDS_Y + (lines.length > 1 ? 27 + 12 * k : 38))
		);
	});

	// A ticker: segments one after the other at twice the size, wrapped over the rows of its
	// band. What does not fit is left out. Returns its length, in UNITs.
	const ticker = (y: number, segments: Segment[]) => {
		font(2);
		const size = 28;
		let pen = 0;
		for (const segment of segments) {
			const width =
				'text' in segment ? Math.ceil(ctx.measureText(segment.text).width) : size + CHAR_W * 2;
			if (pen + width > ATLAS_W * TICKER_ROWS - UNIT) break;
			// A segment across the end of a row is drawn on both: each row cuts its part.
			const rows = new Set([Math.floor(pen / ATLAS_W), Math.floor((pen + width) / ATLAS_W)]);
			for (const row of rows) {
				const x = pen - row * ATLAS_W;
				const top = y + row * BAND;
				ctx.save();
				ctx.beginPath();
				ctx.rect(0, top, ATLAS_W, BAND);
				ctx.clip();
				if ('text' in segment) {
					ctx.fillStyle = segment.color;
					ctx.fillText(segment.text, x, top + 28);
				} else logo(segment.logo, x, top + 5, size);
				ctx.restore();
			}
			pen += width;
		}
		return Math.max(1, Math.ceil(pen / UNIT));
	};
	const text = (value: string, color: string): Segment => ({ text: value, color });
	const gap = text('  //  ', THIRD);
	const projectsLength = ticker(PROJECTS_Y, [
		text(content.site, FIRST),
		gap,
		text(content.labels.projects.toUpperCase(), SECOND),
		gap,
		...projects.flatMap((project, i): Segment[] => {
			const image = logos[i];
			return [...(image ? [{ logo: image }] : []), text(project.name + '   ', WHITE)];
		}),
		text('//  ', THIRD)
	]);
	const entry = content.changelog;
	const changelogLength = ticker(CHANGELOG_Y, [
		text(content.site, FIRST),
		gap,
		...(entry
			? [
					text(`${content.labels.changelog.toUpperCase()} ${entry.date}`, SECOND),
					gap,
					// A title longer than the band is cut, and says so.
					text(entry.title.length > 150 ? entry.title.slice(0, 147) + '...' : entry.title, WHITE),
					gap
				]
			: [])
	]);

	// The page under a blimp, which rolls: the site, then the latest entry with its date. The
	// line left empty at the end is the pause before it starts over.
	font(1);
	const page = [
		{ text: content.site, color: FIRST },
		...(entry
			? [
					{ text: content.labels.changelog.toUpperCase(), color: SECOND },
					{ text: entry.date, color: WHITE },
					...wrap(entry.title, 10).map((line) => ({ text: line, color: WHITE }))
				]
			: [])
	].slice(0, BELLY_LINES - 1);
	page.forEach((line, k) => centered(line.text, line.color, BELLY_W / 2, BELLY_Y + k * LINE + 10));

	// Alpha 0 marks a logo, whose colors are its own; everything else is tinted by the screen.
	const image = ctx.getImageData(0, 0, ATLAS_W, ATLAS_H);
	const px = image.data;
	for (const [x0, y0, w, h] of logoRects)
		for (let y = Math.max(0, y0); y < Math.min(ATLAS_H, y0 + h); y++)
			for (let x = Math.max(0, x0); x < Math.min(ATLAS_W, x0 + w); x++)
				px[(y * ATLAS_W + x) * 4 + 3] = 0;
	// The first texel is the shader's numbers: the projects, the length of the two tickers, the
	// lines of the blimp's page. A green of 0 means there is no content.
	px.set([projects.length, projectsLength, changelogLength, page.length + 1], 0);
	return image;
}

/** A logo ready to be drawn, or null when it does not load: its card shows the name alone. */
async function loadLogo(src: string | undefined): Promise<HTMLImageElement | null> {
	if (!src) return null;
	const image = new Image();
	image.src = src;
	try {
		await image.decode();
		return image;
	} catch {
		return null;
	}
}

let requested = false;

/** Fetches the content and draws the atlas, the first time the flag is on. */
async function prepare() {
	if (requested || !flagOn('content')) return;
	requested = true;
	try {
		const response = await fetch('/city/screens.json');
		if (!response.ok) throw new Error(`screens.json: ${response.status}`);
		const data = (await response.json()) as ScreenData;
		const lang =
			document.querySelector<HTMLElement>('[data-workspace]')?.dataset.lang ??
			document.documentElement.lang;
		const content = data[lang];
		if (!content) throw new Error(`screens.json: no "${lang}"`);
		const family = fontFamily();
		const [logos] = await Promise.all([
			Promise.all(content.projects.slice(0, CARDS).map((project) => loadLogo(project.logo))),
			document.fonts.load(`${FONT_PX}px ${family}`)
		]);
		performance.mark('city-screens-start');
		const image = drawAtlas(content, logos, family);
		performance.measure('city-screens', 'city-screens-start');
		if (!image) return;
		screenSource.image = image;
		screenSource.version++;
	} catch (error) {
		// Without content the screens keep their own programs.
		console.warn('city: no content for the screens', error);
	}
}

onFlags(() => void prepare());
void prepare();

/**
 * GLSL, called by every screen on the color of its own program. `uv` runs 0 to 1 on the
 * screen, `seed` tells one screen from another, `aspect` is its width over its height, `c0`,
 * `c1` and `c2` its three colors. `uBlimpScreen` is 1 while the renderer draws the blimps.
 */
export const SCREEN_CONTENT = `
uniform sampler2D uContent;
uniform float uBlimpScreen;
const vec2 ATLAS = vec2(${ATLAS_W}.0, ${ATLAS_H}.0);
const float BAND = ${BAND}.0;

// The LED at 'led' of the atlas. The mip level comes from the LED grid of the screen, which
// is continuous where a wrapped ticker jumps.
vec3 contentLed(vec2 led, vec2 gx, vec2 gy, vec3 c0, vec3 c1, vec3 c2) {
	vec4 t = textureGrad(uContent, (floor(led) + 0.5) / ATLAS, gx / ATLAS, gy / ATLAS);
	return mix(t.rgb * 1.3, t.r * c0 + t.g * c1 + t.b * c2, t.a);
}

// A ticker 'len' long whose rows start at 'y0' of the atlas, read at 'p'.
vec3 contentTicker(vec2 p, float y0, float len, vec2 gx, vec2 gy, vec3 c0, vec3 c1, vec3 c2) {
	float x = mod(floor(p.x), len);
	float row = floor(x / ATLAS.x);
	return contentLed(vec2(x - row * ATLAS.x, y0 + row * BAND + p.y), gx, gy, c0, c1, c2);
}

vec3 screenContent(vec3 program, vec2 uv, float seed, float aspect, vec3 c0, vec3 c1, vec3 c2) {
	if (!flag(F_CONTENT)) return program;
	vec4 meta = floor(texelFetch(uContent, ivec2(0), 0) * 255.0 + 0.5);
	if (meta.g < 0.5) return program;
	bool blimp = uBlimpScreen > 0.5;
	// Under a blimp the screen is read from ahead or behind, like a marking on a road: the
	// lines run across the hull, and the top is the end that is higher on the display.
	bool belly = blimp && aspect < 3.0;
	if (belly) {
		uv = uv.yx;
		if (dFdy(uv.y) < 0.0) uv = 1.0 - uv;
	}
	// A face whose 'uv' runs right to left as it is seen would show its text mirrored.
	if (dFdx(uv.x) * dFdy(uv.y) - dFdy(uv.x) * dFdx(uv.y) < 0.0) uv.x = 1.0 - uv.x;

	// The LED grid, from the top left. A screen has the rows of a band, more where it is so
	// narrow that a card would not fit across it.
	float rows = blimp ? BAND : max(BAND, floor(100.0 / aspect));
	float cols = belly ? ${BELLY_W}.0 : floor(rows * aspect);
	vec2 g = vec2(uv.x * cols, (1.0 - uv.y) * rows);
	vec2 gx = dFdx(g), gy = dFdy(g);
	// The band, centered on the height of the screen.
	vec2 p = vec2(g.x, g.y - floor((rows - BAND) * 0.5));
	float inBand = step(0.0, p.y) * step(p.y, BAND);

	vec3 col;
	if (belly) {
		// The page rolls up, a row of LEDs at a time.
		float y = mod(floor(p.y) + floor(uTime * 12.0), meta.a * ${LINE}.0);
		col = contentLed(vec2(p.x, ${BELLY_Y}.0 + y), gx, gy, c0, c1, c2);
	} else if (blimp) {
		p.x += floor(uTime * 48.0 + seed * 977.0);
		col = contentTicker(p, ${CHANGELOG_Y}.0, meta.b * ${UNIT}.0, gx, gy, c0, c1, c2);
	} else {
		float prog = floor(fract(seed * 7.31 + floor(uTime * 0.09 + seed * 3.0) * 0.37) * 3.0);
		if (prog > 1.5) return program;
		if (prog < 0.5) {
			p.x += floor(uTime * 36.0 + seed * 977.0);
			col = contentTicker(p, ${PROJECTS_Y}.0, meta.g * ${UNIT}.0, gx, gy, c0, c1, c2);
		} else {
			// A card: one project at a time, centered.
			float slot = floor(h13(vec3(seed * 71.0, floor(uTime * 0.12 + seed * 7.0), 3.0)) * meta.r);
			p.x -= floor((cols - ${CARD_W}.0) * 0.5);
			inBand *= step(0.0, p.x) * step(p.x, ${CARD_W}.0);
			col = contentLed(vec2(slot * ${CARD_W}.0 + p.x, ${CARDS_Y}.0 + p.y), gx, gy, c0, c1, c2);
		}
	}
	// Each LED a dot, until the dots are too small to tell apart.
	vec2 f = fract(g);
	float dotted = step(0.12, f.x) * step(f.x, 0.88) * step(0.12, f.y) * step(f.y, 0.88);
	float fine = max(length(gx), length(gy));
	// A lit panel under the text: a screen seen from far or from the side still glows.
	return (c0 * 0.14 + col * inBand * 1.2) * mix(dotted, 0.6, smoothstep(0.2, 0.5, fine));
}
`;
