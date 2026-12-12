/**
 * The city, generated once from a fixed seed: 40x40 blocks of 40 m with 12 m streets, repeated
 * every 1600 m around the camera (the seam lies beyond the fog). Everything is an instance of a
 * cube or a cylinder, 14 numbers each: position, size, seed, window density, sign, kind, speed,
 * taper, axis of motion (0 still, 1 along z, 2 along x), style.
 *
 * Kinds: 0 building, 1 antenna, 2 beam and pylons, 3 wagon, 5 round tower, 6 bridge, 7 roof
 * billboard, 8 flying car, 9 flag sign, 10 awning, 11 roof unit, 12 chimney, 13 crown blade,
 * 14 crown ring, 16 tank. Building styles: 0 concrete, 1 curtain glass, 2 stepped tower with
 * pilasters, 3 louvred slab, 4 brick, 5 ribbon windows, 6 shed, 7 megastructure, 8 landmark.
 * For a flying car the style is its model (0 small, 1 sedan, 2 cargo, 3 patrol).
 *
 * Ported from docs/concepts/concept-z-citta-banco.html.
 */

/** Block pitch, street width, blocks per side, the period of the city and the far plane, in metres. */
export const P = 40;
export const R = 12;
export const N = 40;
export const L = P * N;
export const FAR = 2000;

/** The landmark tower: a gate astride the central avenue. */
export const LM = { x: R / 2, z: 9 * P + R + 14 };

/** Signed distance on the torus: the city repeats. */
export const wrapD = (a: number, b: number) => {
	let d = (a - b) % L;
	if (d > L / 2) d -= L;
	if (d < -L / 2) d += L;
	return d;
};

/** A building's lot and footprint, kept to hang bridges between neighbours. */
interface Lot {
	lx: number;
	lz: number;
	lw: number;
	ld: number;
	cx: number;
	cz: number;
	w: number;
	d: number;
	h: number;
	plain: boolean;
}

/** The generated city, as the buffers the renderer uploads. */
export interface World {
	/** Cube instances, 14 numbers each. */
	boxes: Float32Array;
	/** Cylinder instances, same layout. */
	cyls: Float32Array;
	/** Lights drawn as points, 8 numbers each. */
	points: Float32Array;
	/** Trails, headlight cones and searchlights, 8 numbers each. */
	ribbons: Float32Array;
	/** Steam puffs: x, y, z, phase, size, rate, seed, kind. */
	puffs: Float32Array;
	/** Blimps: x, y, z, axis, speed, scale, seed, 0. */
	blimps: Float32Array;
	/** What the wet ground reflects, RGBA8, `2N` texels a side. */
	lotGrid: Uint8Array;
	/** The light in the air, RGBA8, `airSize` texels a side. */
	airBytes: Uint8Array;
	airSize: number;
}

/** Generates the city. About 30 thousand boxes: a few tens of milliseconds, once. */
export function buildWorld(): World {
	// A fixed seed: the same city on every visit, so a shot composed on one building keeps it.
	let seed = 7;
	const rnd = () => {
		seed = (seed * 16807) % 2147483647;
		return (seed - 1) / 2147483646;
	};
	const gauss = (x: number, z: number, cx: number, cz: number, sx: number, sz: number) =>
		Math.exp(-(wrapD(x, cx) ** 2 / (2 * sx * sx) + wrapD(z, cz) ** 2 / (2 * sz * sz)));
	// Districts, as weights from 0 to 1: the core of towers around the landmark (plus a second
	// core far away), the old quarter to the south along the avenue, the industrial zone to the
	// south-east. A block draws its kind from them.
	const zones = (x: number, z: number) => ({
		core: Math.min(1, gauss(x, z, LM.x, LM.z, 210, 210) + 0.8 * gauss(x, z, 480, 800, 150, 150)),
		old: gauss(x, z, -30, -150, 230, 150),
		ind: gauss(x, z, 235, 55, 120, 110)
	});
	// Megastructures: two blocks and the street between them, with a portal for the traffic.
	const MEGA = [
		{ i: 4, j: 13, h: 168 },
		{ i: N - 7, j: 11, h: 150 },
		{ i: 11, j: 19, h: 176 }
	];
	// Streets with no flying lanes, per axis: the ones under the megastructures and the ones
	// the low shots fly along.
	const NOLANE = [new Set([5, N - 6, 12]), new Set([33, 34, 35, 36, 37])];
	// Streets with the monorail, per axis.
	const TRACK = [new Set([0, 20]), new Set([12, 30])];
	// Heights of the flying lanes: three between the buildings, one above the roofs.
	const AIR = [44, 76, 100, 236];
	// Heights of the bridges between towers, clear of the lanes.
	const BRIDGE_Y = [55, 110, 128];
	// Streets along x kept low: the large blimps fly there.
	const CORRIDORS = [7, 27];
	// The tallest roof allowed at a point: lower around the landmark, which must dominate.
	function capAt(x: number, z: number) {
		let c = 218;
		const dl = Math.hypot(wrapD(x, LM.x), wrapD(z, LM.z));
		if (dl < 160) c = 190;
		if (dl > 285 && dl < 400) c = 140;
		const dz = wrapD(z, -150);
		if (Math.abs(wrapD(x, R / 2)) < 38 && dz > -75 && dz < 110) c = 32;
		return c;
	}

	const boxes: number[] = [];
	const cyls: number[] = [];
	// Red lights on tall roofs (x, z, height, phase) and searchlights (x, y, z).
	const blinkers: number[] = [];
	const beacons: number[] = [];
	const puffs: number[] = [];
	// The kinds drawn with the cylinder mesh.
	const CYL_KINDS = new Set([5, 12, 14, 16]);
	// One texel per half block, read by the wet ground: height, lit windows, a seed.
	const lotGrid = new Uint8Array(2 * N * 2 * N * 4);
	// The air: a grid of 20 m cells with the light each area puts into the fog. Channels: street
	// lamps and warm lights, then the three sign colors.
	const AG = 80;
	const airGrid = new Float32Array(AG * AG * 4);
	const glowSplat = (x: number, z: number, ch: number, amt: number) => {
		const a =
			(((Math.floor(z / 20) % AG) + AG) % AG) * AG + (((Math.floor(x / 20) % AG) + AG) % AG);
		airGrid[a * 4 + ch] += amt;
	};
	// The lots of every block, kept for the bridges.
	const blocks: Lot[][] = [];
	function addBox(
		x: number,
		y: number,
		z: number,
		w: number,
		h: number,
		d: number,
		winDens: number,
		sign: number,
		kind: number,
		speed = 0,
		taper = 0,
		axis = 0,
		style = 0
	) {
		(CYL_KINDS.has(kind) ? cyls : boxes).push(
			x,
			y,
			z,
			w,
			h,
			d,
			rnd(),
			winDens,
			sign,
			kind,
			speed,
			taper,
			axis,
			style
		);
	}
	// A column of steam: n puffs out of phase from one source.
	function steam(
		x: number,
		y: number,
		z: number,
		size: number,
		rate: number,
		kind: number,
		n: number
	) {
		const sd = rnd();
		for (let k = 0; k < n; k++) puffs.push(x, y, z, (k + rnd() * 0.5) / n, size, rate, sd, kind);
	}
	function fillLots(i: number, j: number, h: number, winDens: number) {
		for (let a = 0; a < 2; a++)
			for (let b = 0; b < 2; b++) {
				const o = ((2 * j + b) * 2 * N + 2 * i + a) * 4;
				lotGrid[o] = Math.min(255, (h / 400) * 255);
				lotGrid[o + 1] = winDens * 255;
				lotGrid[o + 2] = rnd() * 255;
				lotGrid[o + 3] = 255;
			}
	}
	// What sits on a roof: the stair head, the machines, a water tank on low old buildings,
	// antennas, a vent with its steam; in the industrial zone pipes, a silo and a chimney with
	// its plume. `room` is how far up it may still go.
	function roofKit(
		cx: number,
		top: number,
		cz: number,
		w: number,
		d: number,
		style: number,
		D: number,
		room: number
	) {
		const side = Math.min(w, d);
		if (side < 5) return;
		const at = () => [cx + (rnd() - 0.5) * (w - 4), cz + (rnd() - 0.5) * (d - 4)];
		if (rnd() < 0.7) {
			const [x, z] = at();
			addBox(x, top, z, 3 + rnd() * 2, 2.6 + rnd(), 3 + rnd() * 2, 0, 0, 11, 0, 0, 0, 0);
		}
		const n = Math.min(5, Math.floor(side / 5 + rnd() * 2));
		for (let k = 0; k < n; k++) {
			const [x, z] = at();
			addBox(
				x,
				top,
				z,
				1.6 + rnd() * 1.8,
				1 + rnd() * 0.9,
				1.6 + rnd() * 1.8,
				0,
				0,
				11,
				0,
				0,
				0,
				1
			);
			if (k === 0 && D !== 2 && rnd() < 0.22)
				steam(x, top + 1.5, z, 2 + rnd() * 1.5, 0.1 + rnd() * 0.06, 2, 4);
		}
		if ((style === 4 || style === 0 || style === 5) && top < 60 && room > 6.5 && rnd() < 0.5) {
			const [x, z] = at();
			addBox(x, top, z, 2.2, 2.2, 2.2, 0, 0, 11, 0, 0, 0, 2);
			addBox(x, top + 2.2, z, 3.2, 3.2, 3.2, 0, 0, 16);
			addBox(x, top + 5.4, z, 3.4, 0.9, 3.4, 0, 0, 16, 0, 0.92);
		}
		if (D === 1 || D === 3) {
			const na = Math.floor(rnd() * 3);
			for (let k = 0; k < na; k++) {
				const [x, z] = at();
				addBox(x, top, z, 0.3, Math.min(3 + rnd() * 4, room), 0.3, 0, 0, 1);
			}
		}
		if (D === 2) {
			addBox(cx, top + 0.5, cz + (rnd() - 0.5) * d * 0.6, w * 0.86, 0.8, 0.8, 0, 0, 11, 0, 0, 0, 3);
			if (rnd() < 0.5) {
				const [x, z] = at();
				addBox(x, top, z, 5 + rnd() * 3, 5 + rnd() * 5, 5 + rnd() * 3, 0, 0, 16);
			}
			if (rnd() < 0.62) {
				const x = cx + (rnd() < 0.5 ? -1 : 1) * (w / 2 - 3);
				const z = cz + (rnd() < 0.5 ? -1 : 1) * (d / 2 - 3);
				const ch = 34 + rnd() * 34;
				const cw = 3.4 + rnd() * 1.6;
				addBox(x, 0, z, cw, ch, cw, 0, 0, 12, 0, 0.35);
				blinkers.push(x, z, ch + 0.5, rnd());
				steam(x, ch, z, 4.5 + rnd() * 3.5, 0.05 + rnd() * 0.03, 1, 7);
			}
			glowSplat(cx, cz, 0, 0.9);
		}
	}

	// Blocks. Each one draws its district (0 core, 1 old quarter, 2 industrial, 3 the rest), is
	// split into one, two or four lots, and every lot gets a building: height and facade style
	// from the district, then its sign, setbacks, roof, antenna, and at street level flag signs
	// and awnings.
	for (let i = 0; i < N; i++) {
		for (let j = 0; j < N; j++) {
			const bx = i * P + R;
			const bz = j * P + R;
			const B = P - R;
			const blk: Lot[] = [];
			blocks.push(blk);
			if (
				(j === 9 && (i === 0 || i === N - 1)) ||
				MEGA.some((m) => m.j === j && (i === m.i || i === m.i + 1))
			)
				continue;
			const zb = zones(bx + B / 2, bz + B / 2);
			const wts = [zb.core ** 2, (1.4 * zb.old) ** 2, (1.6 * zb.ind) ** 2, 0.07];
			let pick = rnd() * (wts[0] + wts[1] + wts[2] + wts[3]);
			let D = 0;
			while (D < 3 && pick > wts[D]) pick -= wts[D++];
			// One composed building in the old quarter, for the shots that pass by it.
			const hero = i === 1 && j === 37;
			const r = rnd();
			const cut =
				D === 1 ? [0.05, 0.35] : D === 2 ? [0.6, 1] : D === 0 ? [0.35, 0.75] : [0.25, 0.6];
			const split = hero || r < cut[0] ? 1 : r < cut[1] ? 2 : 4;
			const lots: number[][] = [];
			if (split === 1) lots.push([bx, bz, B, B]);
			else if (split === 2) {
				if (rnd() < 0.5) lots.push([bx, bz, B / 2, B], [bx + B / 2, bz, B / 2, B]);
				else lots.push([bx, bz, B, B / 2], [bx, bz + B / 2, B, B / 2]);
			} else
				for (let a = 0; a < 2; a++)
					for (let b = 0; b < 2; b++) lots.push([bx + (a * B) / 2, bz + (b * B) / 2, B / 2, B / 2]);
			const low = CORRIDORS.includes(j) || CORRIDORS.includes(j + 1);
			for (const [lx, lz, lw, ld] of lots) {
				const m = D === 1 ? 0.6 + rnd() * 0.8 : 1 + rnd() * 1.5;
				const w = lw - 2 * m;
				const d = ld - 2 * m;
				const cx = lx + lw / 2;
				const cz = lz + ld / 2;
				const kc = zones(cx, cz).core;
				const av = Math.exp(-(wrapD(cx, R / 2) ** 2) / (2 * 90 * 90));
				const s0 = rnd();
				let h: number, style: number;
				if (D === 1) {
					h = 9 + Math.pow(rnd(), 1.3) * 22;
					style = s0 < 0.55 ? 4 : s0 < 0.75 ? 0 : s0 < 0.9 ? 5 : 2;
				} else if (D === 2) {
					h = 8 + rnd() * 13;
					style = s0 < 0.85 ? 6 : 5;
				} else if (D === 0) {
					h = 22 + Math.pow(rnd(), 1.5) * (40 + 175 * kc);
					if (kc > 0.4 && rnd() < 0.12) h = h * 1.2 + 30;
					style = s0 < 0.4 ? 1 : s0 < 0.6 ? 2 : s0 < 0.78 ? 3 : s0 < 0.9 ? 0 : 5;
				} else {
					h = 8 + Math.pow(rnd(), 1.7) * (28 + 45 * av);
					style = s0 < 0.3 ? 0 : s0 < 0.5 ? 4 : s0 < 0.7 ? 5 : s0 < 0.88 ? 1 : 3;
				}
				let cap = capAt(cx, cz);
				if (low) cap = Math.min(cap, 100 + rnd() * 12);
				if (hero) {
					h = 84;
					style = 2;
					cap = 99;
				}
				h = Math.min(h, cap);
				if (style === 3 && h < 40) style = 0;
				if (style === 2 && h < 26) style = 4;
				const winDens = 0.12 + rnd() * 0.5;
				const side = Math.min(w, d);
				const round = style === 1 && h > 50 && Math.abs(w - d) < 3 && rnd() < 0.3;
				const taper = !round && style === 1 && h > 80 && rnd() < 0.35 ? 0.15 + rnd() * 0.25 : 0;
				// The faces on a street: 0 +x, 1 -x, 2 +z, 3 -z.
				const roadF: number[] = [];
				if (lx + lw === bx + B) roadF.push(0);
				if (lx === bx) roadF.push(1);
				if (lz + ld === bz + B) roadF.push(2);
				if (lz === bz) roadF.push(3);
				let sign = 0;
				const sr = rnd();
				const col = Math.floor(rnd() * 3);
				const sf = roadF[Math.floor(rnd() * roadF.length)];
				const wide = Math.min(w, d) >= 10;
				let shape = -1;
				if (D === 1 && sr < 0.7)
					shape =
						sr < 0.25 ? 0 : sr < 0.45 ? 2 : sr < 0.56 ? 3 : sr < 0.63 ? 4 : wide && h > 20 ? 1 : 2;
				else if (D === 0 && sr < 0.4)
					shape = sr < 0.16 && wide && h > 26 ? 1 : sr < 0.3 ? 0 : sr < 0.36 ? 3 : 4;
				else if (D === 3 && sr < 0.42)
					shape =
						sr < 0.14 ? 0 : sr < 0.24 ? 2 : sr < 0.3 ? 3 : sr < 0.34 ? 4 : wide && h > 26 ? 1 : 0;
				else if (D === 2 && sr < 0.1) shape = 2;
				if (hero) shape = 0;
				if (shape >= 0 && h > 12 && !round) {
					sign = shape * 12 + 1 + sf + 4 * col;
					glowSplat(cx, cz, 1 + col, shape === 1 ? 1.2 : 0.5);
				}
				const steps =
					style === 2
						? h > 100
							? [0.5, 0.25, 0.15, 0.1]
							: h > 50
								? [0.58, 0.27, 0.15]
								: [0.7, 0.3]
						: null;
				const total = h;
				if (steps) h = total * steps[0];
				if (round) addBox(cx, 0, cz, side, h, side, winDens, 0, 5, 0, 0, 0, style);
				else addBox(cx, 0, cz, w, h, d, winDens, sign, 0, 0, taper, 0, style);
				blk.push({ lx, lz, lw, ld, cx, cz, w, d, h, plain: !round && !taper });
				for (let a = Math.round((lx - bx) / (B / 2)); a < Math.round((lx + lw - bx) / (B / 2)); a++)
					for (
						let b = Math.round((lz - bz) / (B / 2));
						b < Math.round((lz + ld - bz) / (B / 2));
						b++
					) {
						const o = ((2 * j + b) * 2 * N + 2 * i + a) * 4;
						lotGrid[o] = Math.min(255, (h / 400) * 255);
						lotGrid[o + 1] = winDens * 255;
						lotGrid[o + 2] = rnd() * 255;
						lotGrid[o + 3] = 255;
					}
				let top = h;
				let tw = (round ? side : w) * (1 - taper);
				let td = (round ? side : d) * (1 - taper);
				if (steps) {
					for (let t = 1; t < steps.length; t++) {
						const k = 0.7 + rnd() * 0.1;
						tw *= k;
						td *= k;
						addBox(cx, top, cz, tw, total * steps[t], td, winDens, 0, 0, 0, 0, 0, 2);
						top += total * steps[t];
					}
				} else if (!low && (style === 1 || style === 0) && h > 90 && rnd() < 0.5) {
					const k = 0.55 + rnd() * 0.2;
					const h2 = h * (0.2 + rnd() * 0.25);
					if (top + h2 <= cap) {
						tw *= k;
						td *= k;
						addBox(cx, top, cz, tw, h2, td, winDens, 0, round ? 5 : 0, 0, 0, 0, style);
						top += h2;
					}
				}
				const room = cap + 8 - top;
				if (!round) roofKit(cx, top, cz, tw, td, style, D, room);
				if (
					!steps &&
					!round &&
					!taper &&
					top === h &&
					h > 20 &&
					h < 85 &&
					side >= 10 &&
					room > 8.5 &&
					rnd() < 0.16
				) {
					const e = rnd() < 0.5 ? -1 : 1;
					const bc = Math.floor(rnd() * 3);
					if (rnd() < 0.5) addBox(cx, h + 1.6, cz + e * (d / 2 - 0.5), w * 0.9, 6.5, 0.4, 0, bc, 7);
					else addBox(cx + e * (w / 2 - 0.5), h + 1.6, cz, 0.4, 6.5, d * 0.9, 0, bc, 7);
					glowSplat(cx, cz, 1 + bc, 1);
				}
				if (top > 100 && !low && rnd() < 0.6) {
					const ah = Math.min(10 + rnd() * 22, cap + 10 - top);
					addBox(cx, top, cz, 0.7, ah, 0.7, 0, 0, 1);
					blinkers.push(cx, cz, top + ah + 0.6, rnd());
				} else if (top > 80) {
					blinkers.push(cx, cz, top + 0.6, rnd());
					if (rnd() < 0.1) beacons.push(cx, top + 0.5, cz);
				}
				if (D === 2 || round) continue;
				const pSign = D === 1 ? 0.6 : D === 3 ? 0.28 : 0.14;
				const pAwn = D === 1 ? 0.6 : D === 3 ? 0.25 : 0;
				for (const f of roadF) {
					if ((f === 0 && TRACK[0].has((i + 1) % N)) || (f === 2 && TRACK[1].has((j + 1) % N)))
						continue;
					const sx = f === 0 ? 1 : f === 1 ? -1 : 0;
					const sz = f === 2 ? 1 : f === 3 ? -1 : 0;
					const len = sx ? d : w;
					const nS = rnd() < pSign ? 1 + (D === 1 && rnd() < 0.4 ? 1 : 0) : 0;
					for (let k = 0; k < nS; k++) {
						const y0 = 5 + rnd() * (D === 0 ? 16 : 7);
						const sh = Math.min(3.5 + rnd() * (D === 0 ? 12 : 6), h - y0 - 1);
						if (sh < 2.5) continue;
						const o = (rnd() - 0.5) * (len - 3);
						const sc = Math.floor(rnd() * 3);
						const out = 1.5 + rnd() * 0.5;
						if (sx) addBox(cx + sx * (w / 2 + 0.2 + out / 2), y0, cz + o, out, sh, 0.35, 0, sc, 9);
						else addBox(cx + o, y0, cz + sz * (d / 2 + 0.2 + out / 2), 0.35, sh, out, 0, sc, 9);
						glowSplat(cx + sx * 8, cz + sz * 8, 1 + sc, 0.45);
					}
					if ((style === 4 || style === 0 || style === 5) && rnd() < pAwn) {
						const ac = Math.floor(rnd() * 3);
						if (sx) addBox(cx + sx * (w / 2 + 0.8), 3.5, cz, 1.6, 0.3, d - 1.5, 0, ac, 10);
						else addBox(cx, 3.5, cz + sz * (d / 2 + 0.8), w - 1.5, 0.3, 1.6, 0, ac, 10);
						glowSplat(cx + sx * 8, cz + sz * 8, 0, 0.35);
					}
				}
			}
		}
	}

	for (const m of MEGA) {
		const x0 = m.i * P + R + 1;
		const cx = x0 + 33;
		const cz = m.j * P + R + 14;
		const c = Math.floor(rnd() * 3);
		for (const s of [-1, 1]) addBox(cx + s * 20, 0, cz, 26, 34, 26, 0.5, 0, 0, 0, 0, 0, 7);
		addBox(cx, 34, cz, 66, m.h * 0.6 - 34, 26, 0.55, 12 + 1 + 3 + 4 * c, 0, 0, 0, 0, 7);
		addBox(cx, m.h * 0.6, cz, 54, m.h * 0.26, 22, 0.55, 0, 0, 0, 0, 0, 7);
		addBox(cx, m.h * 0.86, cz, 38, m.h * 0.14, 18, 0.55, 0, 0, 0, 0, 0, 7);
		for (const s of [-1, 1]) {
			addBox(cx + s * 15, m.h, cz, 0.8, 16, 0.8, 0, 0, 1);
			blinkers.push(cx + s * 15, cz, m.h + 16.6, rnd());
		}
		beacons.push(cx, m.h + 0.5, cz);
		fillLots(m.i, m.j, m.h * 0.6, 0.55);
		fillLots(m.i + 1, m.j, m.h * 0.6, 0.55);
		glowSplat(cx, cz - 20, 1 + c, 2.5);
	}

	// The landmark: two legs astride the central avenue, a body joining them from 112 m up (the
	// avenue, its lanes and the small blimps pass underneath), two horns with blades of light, a
	// ring hanging between the horns and a wide collar below them.
	const crownBeams: number[] = [];
	{
		const { x: cx, z: cz } = LM;
		for (const s of [-1, 1]) addBox(cx + s * 20, 0, cz, 26, 112, 26, 0.45, 0, 0, 0, 0, 0, 8);
		addBox(cx, 112, cz, 66, 178, 26, 0.5, 0, 0, 0, 0, 0, 8);
		for (const s of [-1, 1]) {
			addBox(cx + s * 23, 290, cz, 20, 62, 22, 0.5, 0, 0, 0, 0, 0, 8);
			for (const [bx, bz, bh] of [
				[-8, -9, 44],
				[8, -9, 26],
				[-8, 9, 26],
				[8, 9, 44],
				[0, 0, 62]
			])
				addBox(cx + s * (23 + bx * (s > 0 ? 1 : -1)), 352, cz + bz, 2.2, bh, 2.2, 0, 0, 13);
			blinkers.push(cx + s * 23, cz, 415, 0.3 + s * 0.2);
		}
		addBox(cx, 319, cz, 24, 2.2, 24, 0, 0, 14);
		addBox(cx, 281, cz, 92, 2.4, 92, 0, 0, 14);
		for (let k = 0; k < 3; k++) crownBeams.push(cx, 354, cz, k / 3 + 0.1, 0.05, 520, 11, 0);
		crownBeams.push(cx, 322, cz, 0, 0, 420, 12, 0);
		fillLots(0, 9, 290, 0.5);
		fillLots(N - 1, 9, 290, 0.5);
		glowSplat(cx - 30, cz - 20, 3, 1.5);
		glowSplat(cx + 30, cz - 20, 3, 1.5);
	}

	// Bridges: between two tall plain buildings that face each other across a street.
	for (let i = 0; i < N; i++)
		for (let j = 0; j < N; j++)
			for (const ax of [0, 1]) {
				const A = blocks[i * N + j];
				const i2 = ax ? i : (i + 1) % N;
				const j2 = ax ? (j + 1) % N : j;
				const off = (ax ? j : i) === N - 1 ? L : 0;
				for (const a of A)
					for (const b of blocks[i2 * N + j2]) {
						if (!a.plain || !b.plain || Math.min(a.h, b.h) < 64) continue;
						const [au, ad, av, aw] = ax ? [a.cx, a.w, a.cz, a.d] : [a.cz, a.d, a.cx, a.w];
						const [bu, bd, bv, bw] = ax
							? [b.cx, b.w, b.cz + off, b.d]
							: [b.cz, b.d, b.cx + off, b.w];
						const edgeA = ax ? a.lz + a.ld : a.lx + a.lw;
						const edgeB = (ax ? b.lz : b.lx) + off;
						if (Math.abs(edgeB - edgeA - R) > 0.01) continue;
						const u0 = Math.max(au - ad / 2, bu - bd / 2);
						const u1 = Math.min(au + ad / 2, bu + bd / 2);
						if (u1 - u0 < 6 || rnd() > 0.45) continue;
						const y = BRIDGE_Y.filter((q) => q + 8 < Math.min(a.h, b.h)).pop() ?? BRIDGE_Y[0];
						const u = u0 + 2.5 + rnd() * (u1 - u0 - 5);
						const v0 = av + aw / 2;
						const v1 = bv - bw / 2;
						if (ax) addBox(u, y, (v0 + v1) / 2, 4, 3.2, v1 - v0, 0, 0, 6);
						else addBox((v0 + v1) / 2, y, u, v1 - v0, 3.2, 4, 0, 0, 6);
					}
			}

	// Monorail: axis, street, speed. The beam runs above the pavement at 17 m, three trains a line.
	const TRACKS = [
		[0, 0, 44],
		[0, 20, -36],
		[1, 12, 38],
		[1, 30, -34]
	];
	for (const [axis, road, speed] of TRACKS) {
		const lat = road * P + 1.2;
		const put = (
			along: number,
			y: number,
			w: number,
			h: number,
			len: number,
			kind: number,
			sp = 0
		) =>
			axis
				? addBox(along, y, lat, len, h, w, 0, 0, kind, sp, 0, sp ? 2 : 0)
				: addBox(lat, y, along, w, h, len, 0, 0, kind, sp, 0, sp ? 1 : 0);
		for (let k = 0; k < N; k++) {
			put(k * P + P / 2, 15.6, 1.6, 1.4, P, 2);
			put(k * P + R + 14, 0, 1, 15.6, 1, 2);
		}
		for (let tr = 0; tr < 3; tr++) {
			const start = ((tr + rnd() * 0.5) * L) / 3;
			for (let wg = 0; wg < 5; wg++) put(start + wg * 15, 17, 3, 3.4, 14, 3, speed);
		}
	}

	// Points: aA = axis, street, lane, direction; aB = phase, speed, kind, height. Kinds: 0 street
	// lamp, 1 car, 2 a tower's red light, 3 flying car, 4 drone (aA = center x, center z, radius,
	// seed; aB = phase, turns, 4, height), 6 a patrol's flasher.
	// Ribbons: the same fields for the trails of the flying cars (kind 0-2, the color) and the
	// cone of their headlights (3); for the searchlights aA = x, y, z, phase and aB = speed,
	// length, 10 (11 and 12 the landmark's).
	const points: number[] = [];
	const ribbons: number[] = [];
	for (let axis = 0; axis < 2; axis++) {
		for (let k = 0; k < N; k++) {
			const road = k * P;
			for (let s = 0; s < L; s += 18) {
				points.push(axis, road, 0.6, 0, s, 0, 0, 7);
				points.push(axis, road, R - 0.6, 0, s + 9, 0, 0, 7);
			}
			const zr = axis ? zones(LM.x, road) : zones(road, LM.z);
			const busy = 0.5 + Math.min(1, zr.core + 0.4 * zr.old);
			for (const [lane, dir] of [
				[R / 2 - 4.5, -1],
				[R / 2 - 1.5, -1],
				[R / 2 + 1.5, 1],
				[R / 2 + 4.5, 1]
			]) {
				const n = Math.round(6 + 10 * busy);
				for (let c = 0; c < n; c++)
					points.push(axis, road, lane, dir, rnd() * L, 7 + rnd() * 9, 1, 0.9);
			}
			// Flying lanes: above the street, both ways at each height, every car of a lane at the
			// same speed, so they never pass through each other.
			const main = axis === 0 && k === 0;
			AIR.forEach((alt, ai) => {
				if (NOLANE[axis].has(k) || (main && (ai === 1 || ai === 3))) return;
				if (!main && rnd() > (ai === 3 ? 0.3 : 0.2 + 0.38 * busy - ai * 0.1)) return;
				for (const dir of [-1, 1]) {
					const lane = R / 2 + dir * 2.7;
					const n = Math.round((main ? 8 : 2) + 5 * busy * rnd());
					const sp = 20 + rnd() * 18;
					for (let c = 0; c < n; c++) {
						const ph = ((c + 0.1 + 0.6 * rnd()) / n) * L;
						const col = Math.floor(rnd() * 3);
						const vr = rnd();
						const model = vr < 0.3 ? 0 : vr < 0.78 ? 1 : vr < 0.95 ? 2 : 3;
						const [cw, ch, cl] = [
							[1.7, 1.0, 3.4],
							[2.1, 1.25, 4.8],
							[2.6, 2.3, 9.5],
							[2.1, 1.3, 5.2]
						][model];
						const tp = model === 2 ? 0.15 : 0.5;
						points.push(
							axis,
							road,
							lane,
							dir,
							ph,
							sp,
							model === 3 ? 6 : 3,
							alt + (model === 3 ? 0.9 : 0)
						);
						ribbons.push(axis, road, lane, dir, ph, sp, col, alt);
						ribbons.push(axis, road, lane, dir, ph, sp, 3, alt);
						if (axis)
							addBox(ph, alt - ch / 2, road + lane, cl, ch, cw, 0, col, 8, sp * dir, tp, 2, model);
						else
							addBox(road + lane, alt - ch / 2, ph, cw, ch, cl, 0, col, 8, sp * dir, tp, 1, model);
					}
				}
			});
		}
	}
	for (let b = 0; b < blinkers.length; b += 4)
		points.push(-1, blinkers[b], blinkers[b + 1], 0, blinkers[b + 3], 0, 2, blinkers[b + 2]);
	for (let b = 0; b < beacons.length; b += 3)
		for (let k = 0; k < 2; k++)
			ribbons.push(
				beacons[b],
				beacons[b + 1],
				beacons[b + 2],
				rnd(),
				0.12 + rnd() * 0.12,
				420 + rnd() * 200,
				10,
				0
			);
	ribbons.push(...crownBeams);
	// Drone swarms: around the crown, over the old quarter, over the core.
	for (const [x, z, y, r0, n] of [
		[LM.x, LM.z, 372, 44, 46],
		[LM.x, LM.z, 250, 62, 30],
		[70, -90, 62, 26, 26],
		[-110, -240, 70, 30, 22],
		[150, 250, 150, 40, 30],
		[-170, 330, 170, 36, 26],
		[250, 40, 90, 34, 22]
	])
		for (let k = 0; k < n; k++)
			points.push(
				x,
				z,
				r0 * (0.55 + rnd() * 0.7),
				rnd(),
				rnd(),
				(rnd() < 0.5 ? -1 : 1) * (0.1 + rnd() * 0.14),
				4,
				y + (rnd() - 0.5) * 14
			);
	// Steam from the manholes, where the street is alive.
	for (let k = 0; k < 1100; k++) {
		const axis = rnd() < 0.5;
		const road = Math.floor(rnd() * N) * P + 2 + rnd() * (R - 4);
		const s = rnd() * L;
		const x = axis ? s : road;
		const z = axis ? road : s;
		const zc = zones(x, z);
		if (rnd() > zc.old * 1.2 + zc.core * 0.45 + 0.06) continue;
		steam(x, 0.3, z, 1.5 + rnd() * 1.3, 0.14 + rnd() * 0.1, 0, 4);
	}

	// The air: street lamps everywhere, then three blur passes on the torus.
	for (let a = 0; a < AG * AG; a++) airGrid[a * 4] += 0.9;
	for (let pass = 0; pass < 3; pass++) {
		const src = airGrid.slice();
		for (let z = 0; z < AG; z++)
			for (let x = 0; x < AG; x++)
				for (let c = 0; c < 4; c++) {
					let s = 0;
					for (let dz = -1; dz <= 1; dz++)
						for (let dx = -1; dx <= 1; dx++)
							s +=
								src[(((z + dz + AG) % AG) * AG + ((x + dx + AG) % AG)) * 4 + c] *
								(dx && dz ? 1 : dx || dz ? 2 : 4);
					airGrid[(z * AG + x) * 4 + c] = s / 16;
				}
	}
	const airBytes = new Uint8Array(AG * AG * 4);
	for (let a = 0; a < airGrid.length; a++)
		airBytes[a] = Math.min(255, airGrid[a] * (a % 4 ? 150 : 110));

	// Blimps: x, y, z, axis (0 along z, 1 along x), speed, scale, seed. Two small ones follow the
	// central avenue and pass under the landmark, three large ones cross on the corridors.
	const blimps = [
		[R / 2, 88, 250, 0, 7, 0.5, 0.13],
		[R / 2, 88, 1050, 0, 7, 0.5, 0.61],
		[100, 160, CORRIDORS[0] * P + R / 2, 1, 5, 1, 0.37],
		[900, 160, CORRIDORS[0] * P + R / 2, 1, 5, 1, 0.83],
		[500, 160, CORRIDORS[1] * P + R / 2, 1, 5, 1, 0.29]
	].flatMap((b) => [...b, 0]);

	return {
		boxes: new Float32Array(boxes),
		cyls: new Float32Array(cyls),
		points: new Float32Array(points),
		ribbons: new Float32Array(ribbons),
		puffs: new Float32Array(puffs),
		blimps: new Float32Array(blimps),
		lotGrid,
		airBytes,
		airSize: AG
	};
}
