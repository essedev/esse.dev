/**
 * Writes a project logo as a tile: a rounded square tinted with the project's accent and,
 * centered on it, either one Lucide glyph in the accent (for projects without a mark of their
 * own) or the project's own mark (a transparent image, so it sits on the same tile as the
 * others). An SVG with no margin around the tile: every logo on the site that has no tile of
 * its own comes from here, so they share one geometry. Every logo comes in two, one per
 * theme: `<out>.svg` on the dark tile and `<out>-light.svg` on a light tile tinted with the
 * accent, the glyph in the accent darkened for the light (light-accent.ts); a mark stays as it is.
 *
 * An app's own icon (`--icon`) is not used as it comes: iOS draws icons full bleed and masks
 * them, macOS draws its own rounded square with a margin, and either would break the row. Its
 * margin and shadow are cut and it is clipped to the same tile, `--overscan` (a share of
 * the side, default 0) enlarging it past the tile when its own corners are rounder than ours.
 *
 * Usage: node --experimental-strip-types scripts/render-logo.ts <lucide-name | mark-file> <#accent> <out.svg> [--tile=#rrggbb]
 *        node --experimental-strip-types scripts/render-logo.ts --light <logo.svg> [...]
 *        node --experimental-strip-types scripts/render-logo.ts --icon <icon-file> <out.svg> [--icon-light=<file>] [--overscan=0.04]
 * `--tile` sets the dark tile's base colour (default the site's dark #121019): a light one for
 * a mark drawn with dark outlines, which would sink into the dark tile. `--light` writes the
 * light variant of logos already made here, read back from their SVG.
 * Examples:
 *   node --experimental-strip-types scripts/render-logo.ts plug '#7dd3fc' src/content/projects/mcpbelt/logo.svg
 *   node --experimental-strip-types scripts/render-logo.ts mark.png '#fb7185' src/content/projects/zeno/logo.svg
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import sharp from 'sharp';
import { lightAccent } from './light-accent.ts';

type Theme = 'dark' | 'light';

const DARK_TILE = '#121019';
/** The light tile: a step lighter than the light theme's blue-grey glass. */
const LIGHT_TILE = '#f1f3fa';

const MIME: Record<string, string> = {
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.webp': 'image/webp'
};

/** The project's own mark, embedded: 90 of 128, the share Portsage's book has on its tile. */
function mark(path: string): string {
	const type = MIME[extname(path).toLowerCase()];
	if (!type) throw new Error(`a mark must be svg, png or webp: ${path}`);
	const href = `data:${type};base64,${readFileSync(path).toString('base64')}`;
	return `<image x="19" y="19" width="90" height="90" preserveAspectRatio="xMidYMid meet" href="${href}"/>`;
}

/** A Lucide glyph, 64 of 128 (scale 64/24 from Lucide's 24 grid), stroke 2 in icon units. */
function glyph(name: string, color: string): string {
	// The icon data of @lucide/astro, the same set the site uses: one file per icon.
	// The package exports no package.json, so the folder is reached from the project root.
	const icons = join(process.cwd(), 'node_modules/@lucide/astro/src/icons');
	if (!readdirSync(icons).includes(`${name}.ts`)) {
		console.error(`no Lucide icon named "${name}" and no such file (see https://lucide.dev/icons)`);
		process.exit(1);
	}
	const source = readFileSync(join(icons, `${name}.ts`), 'utf8');
	const match = source.match(/"node":(\[.*?\])\}/s);
	if (!match) throw new Error(`cannot read the icon data of ${name}`);
	const nodes = JSON.parse(match[1]) as [string, Record<string, string>][];
	const attrs = (a: Record<string, string>) =>
		Object.entries(a)
			.filter(([k]) => k !== 'key')
			.map(([k, v]) => `${k}="${v}"`)
			.join(' ');
	const paths = nodes.map(([tag, a]) => `<${tag} ${attrs(a)}/>`).join('');
	return `<g transform="translate(32 32) scale(${64 / 24})" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</g>`;
}

/** The tile around a glyph or mark, in one theme. The light one is tinted with the bright
 * accent, stronger than the dark one, and draws a hairline: a paper tile melted into the
 * paper page. The glyph on it takes the darkened accent. */
function tileSvg(content: string, accent: string, tile: string, theme: Theme): string {
	const [from, to] = theme === 'light' ? [0.34, 0.16] : [0.24, 0.08];
	const hairline =
		theme === 'light'
			? '\n\t<rect x="0.5" y="0.5" width="127" height="127" rx="27.5" fill="none" stroke="#1c2a6e" stroke-opacity="0.12"/>'
			: '';
	return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
	<defs>
		<linearGradient id="t" x1="0" y1="0" x2="1" y2="1">
			<stop offset="0" stop-color="${accent}" stop-opacity="${from}"/>
			<stop offset="1" stop-color="${accent}" stop-opacity="${to}"/>
		</linearGradient>
	</defs>
	<rect width="128" height="128" rx="28" fill="${tile}"/>
	<rect width="128" height="128" rx="28" fill="url(#t)"/>${hairline}
	${content}
</svg>
`;
}

/** The side an app icon is rasterized at: sharp on the largest size the site shows a logo. */
const ICON_PX = 256;

/**
 * The icon cut to its opaque body. A transparent margin is not enough to trim: a macOS icon
 * casts a soft shadow below its rounded square, which a plain trim keeps and the tile squashes.
 */
async function opaqueBody(file: string): Promise<Buffer> {
	const image = sharp(readFileSync(file), { density: 144 }).ensureAlpha();
	const { data, info } = await image.clone().raw().toBuffer({ resolveWithObject: true });
	let [left, top, right, bottom] = [info.width, info.height, -1, -1];
	for (let y = 0; y < info.height; y++)
		for (let x = 0; x < info.width; x++)
			if (data[(y * info.width + x) * info.channels + 3] >= 250) {
				left = Math.min(left, x);
				right = Math.max(right, x);
				top = Math.min(top, y);
				bottom = Math.max(bottom, y);
			}
	if (right < 0) throw new Error(`${file}: no opaque pixel to make a tile of`);
	return image
		.extract({ left, top, width: right - left + 1, height: bottom - top + 1 })
		.png()
		.toBuffer();
}

/**
 * An app icon clipped to the tile: cut to its opaque body, scaled to fill the tile and
 * `overscan` beyond it, then cut with the tile's corner. The light theme's copy draws the
 * hairline of the other light tiles.
 */
async function iconSvg(file: string, overscan: number, theme: Theme): Promise<string> {
	const png = await sharp(await opaqueBody(file))
		.resize(ICON_PX, ICON_PX, { fit: 'fill' })
		.png({ compressionLevel: 9 })
		.toBuffer();
	const o = Math.round(128 * overscan * 100) / 100;
	const hairline =
		theme === 'light'
			? '\n\t<rect x="0.5" y="0.5" width="127" height="127" rx="27.5" fill="none" stroke="#1c2a6e" stroke-opacity="0.12"/>'
			: '';
	return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
	<defs>
		<clipPath id="tile"><rect width="128" height="128" rx="28"/></clipPath>
	</defs>
	<image x="${-o}" y="${-o}" width="${128 + 2 * o}" height="${128 + 2 * o}" preserveAspectRatio="none" clip-path="url(#tile)" href="data:image/png;base64,${png.toString('base64')}"/>${hairline}
</svg>
`;
}

/** The path of the light variant: `logo.svg` gives `logo-light.svg`. */
function lightPath(out: string): string {
	const ext = extname(out);
	return join(dirname(out), `${basename(out, ext)}-light${ext}`);
}

/** The light variant of a logo made here, read back from its SVG: accent, and glyph or mark. */
function lightFrom(file: string) {
	const svg = readFileSync(file, 'utf8');
	const accent = svg.match(/stop-color="(#[0-9a-f]{6})"/i)?.[1];
	const content = svg.match(/fill="url\(#t\)"\/>\s*([\s\S]*?)\s*<\/svg>/)?.[1];
	if (!accent || !content || content.includes('stroke-opacity="0.12"')) {
		console.error(`${file}: not a dark logo made by render-logo.ts`);
		process.exit(1);
	}
	const ink = lightAccent(accent);
	const light = content.replaceAll(`stroke="${accent}"`, `stroke="${ink}"`);
	writeFileSync(lightPath(file), tileSvg(light, accent, LIGHT_TILE, 'light'));
	console.log(`${lightPath(file)} (light of ${file}, ${ink})`);
}

const args = process.argv.slice(2);
const files = args.filter((a) => !a.startsWith('--'));
const option = (name: string) =>
	args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
if (args.includes('--icon')) {
	const [icon, out] = files;
	const light = option('icon-light');
	const overscan = Number(option('overscan') ?? 0);
	if (!icon || !out || !existsSync(icon) || (light && !existsSync(light)) || !(overscan >= 0)) {
		console.error(
			'usage: render-logo.ts --icon <icon-file> <out.svg> [--icon-light=<file>] [--overscan=0.04]'
		);
		process.exit(1);
	}
	writeFileSync(out, await iconSvg(icon, overscan, 'dark'));
	if (light) writeFileSync(lightPath(out), await iconSvg(light, overscan, 'light'));
	console.log(
		`${out}${light ? ` and ${lightPath(out)}` : ''} (icon ${icon}, overscan ${overscan})`
	);
} else if (args.includes('--light')) {
	if (!files.length) {
		console.error('usage: render-logo.ts --light <logo.svg> [...]');
		process.exit(1);
	}
	files.forEach(lightFrom);
} else {
	const [symbol, accent, out] = files;
	const tile = option('tile') ?? DARK_TILE;
	const hex = /^#[0-9a-f]{6}$/i;
	if (!symbol || !hex.test(accent ?? '') || !out || !hex.test(tile)) {
		console.error(
			'usage: render-logo.ts <lucide-name | mark-file> <#rrggbb> <out.svg> [--tile=#rrggbb]'
		);
		process.exit(1);
	}
	const isMark = existsSync(symbol);
	const ink = lightAccent(accent);
	writeFileSync(out, tileSvg(isMark ? mark(symbol) : glyph(symbol, accent), accent, tile, 'dark'));
	writeFileSync(
		lightPath(out),
		tileSvg(isMark ? mark(symbol) : glyph(symbol, ink), accent, LIGHT_TILE, 'light')
	);
	console.log(`${out} and ${lightPath(out)} (${isMark ? 'mark' : 'glyph'} ${symbol}, ${accent})`);
}
