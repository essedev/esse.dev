import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

// Every project logo is the same tile (docs/features/progetti.md, Images): a 128 square with
// the 28 corner of scripts/render-logo.ts and no margin, so the list reads as one row of
// icons. An app icon used as it comes (full bleed from iOS, its own rounded square from
// macOS) breaks it: this compares each logo's silhouette with the tile's, pixel by pixel.

const SIDE = 128;
const DIR = 'src/content/projects';

/** The alpha channel of an image drawn on the tile's square. */
async function alpha(input: Buffer): Promise<Buffer> {
	return sharp(input, { density: 144 })
		.resize(SIDE, SIDE, { fit: 'fill' })
		.ensureAlpha()
		.extractChannel('alpha')
		.raw()
		.toBuffer();
}

const tile = alpha(
	Buffer.from(
		`<svg xmlns="http://www.w3.org/2000/svg" width="${SIDE}" height="${SIDE}"><rect width="${SIDE}" height="${SIDE}" rx="28"/></svg>`
	)
);

const logos = readdirSync(DIR).flatMap((project) => {
	const meta = JSON.parse(readFileSync(join(DIR, project, 'meta.json'), 'utf8')) as {
		logo?: string;
		logoLight?: string;
	};
	return [meta.logo, meta.logoLight]
		.filter((file): file is string => !!file)
		.map((file) => join(DIR, project, file));
});

describe('project logos', () => {
	it.each(logos)('%s has the shape of the tile', async (file) => {
		const [got, want] = await Promise.all([alpha(readFileSync(file)), tile]);
		// Antialiasing differs by renderer along the curve: a pixel may disagree by a few
		// steps, never be on one side of the edge in one and on the other in the other.
		let worst = 0;
		for (let i = 0; i < want.length; i++) worst = Math.max(worst, Math.abs(got[i] - want[i]));
		expect(worst).toBeLessThan(32);
	});
});
