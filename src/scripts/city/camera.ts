/**
 * The city's camera: a director that cuts between composed shots, in a loop. Each shot has a
 * movement of its own at a constant speed, so a cut finds it already moving, and the cut is a
 * short fade through black on the exposure: one scene per frame, never two blended.
 *
 * A shot can also be held (the camera that follows the page, `direction.ts`): then it enters
 * from black once and swings between its two ends for as long as it stays on air, slower than
 * in the loop and with no cut, since nobody knows how long a page is read.
 *
 * Where the shots fly: above 246 m there is nothing but the landmark (roofs stop at 218 m plus
 * their machines, the top lanes run at 236 m); lower down only along streets with no flying
 * lanes and no monorail, or over a block checked by hand. The two that follow something move
 * to a new place on every loop, because the traffic does not repeat: both stay where the
 * whole city is clear, above the roofs or in the corridor the blimp flies in.
 */
import { onAirSince } from './direction';
import { LM, P, R, wrapD, type World } from './world';

export type Vec3 = [number, number, number];

/** Vertical field of view, in radians. */
export const FOV = (55 * Math.PI) / 180;

/** Seconds of fade to black, out of a shot and into the next. */
const CUT = 0.3;

/** A held shot takes this many times its length in the loop to go from one end to the other. */
const HOLD_STRETCH = 2;
/** Where along that swing a held shot enters, so the cut finds it already moving. */
const HOLD_LEAD = 0.15;

/** What the renderer needs for a frame: where the camera is, what it looks at, how much light. */
export interface Frame {
	eye: Vec3;
	target: Vec3;
	/** 0 on a cut, 1 once the shot is in. */
	fade: number;
}

/** The shots, by name: what `direction.ts` picks from. */
export type ShotName =
	| 'wide'
	| 'oldQuarter'
	| 'chase'
	| 'industrial'
	| 'rise'
	| 'down'
	| 'towers'
	| 'blimp'
	| 'crown'
	| 'outskirts';

interface Shot {
	name: ShotName;
	/** Seconds. */
	d: number;
	/** The `u` of the frame that stands for the shot when nothing moves. */
	still: number;
	/** `u` runs 0 to 1 along the shot, `t` is the scene's time, `t0` the time of the cut. */
	at(u: number, t: number, t0: number): [Vec3, Vec3];
}

/** The director over a generated city. `aspect` is the canvas width over its height. */
export function createDirector(world: World, aspect: () => number) {
	// The target that leaves `focus` shifted left by a fraction of half the screen: the
	// subject stays in the left third, since the window's pane covers the right.
	const aim = (e: Vec3, focus: Vec3, shift: number): Vec3 => {
		const dx = focus[0] - e[0];
		const dz = focus[2] - e[2];
		const th = Math.atan(shift * Math.tan(FOV / 2) * aspect());
		const c = Math.cos(th);
		const s = Math.sin(th);
		return [e[0] + dx * c - dz * s, focus[1], e[2] + dz * c + dx * s];
	};

	// The lane above the roofs heading north, east of the landmark, the closest to 150 m away.
	const chase = (() => {
		const lanes = new Map<number, { x: number; speed: number; z: number[] }>();
		const b = world.boxes;
		for (let i = 0; i < b.length; i += 14) {
			if (b[i + 9] !== 8 || b[i + 12] !== 1 || b[i + 10] <= 0 || b[i + 1] < 200) continue;
			const lane = lanes.get(b[i]) ?? { x: b[i], speed: b[i + 10], z: [] };
			lane.z.push(b[i + 2]);
			lanes.set(b[i], lane);
		}
		const off = (lane: { x: number }) => Math.abs(wrapD(lane.x, LM.x) - 150);
		return [...lanes.values()].sort((p, q) => off(p) - off(q))[0];
	})();
	// The large blimp on the first corridor: x, y, z and its speed along x.
	const [blimpX, blimpY, blimpZ, , blimpSpeed] = world.blimps.subarray(16, 24);

	const wide: Shot = {
		// Long shot: from the south-west, high, moving in on the landmark as it leaves the fog.
		name: 'wide',
		d: 12,
		still: 0.85,
		at(u) {
			const a = -2.3 + 0.1 * u;
			const r = 620 - 140 * u;
			const e: Vec3 = [LM.x + Math.cos(a) * r, 320 - 45 * u, LM.z + Math.sin(a) * r];
			return [e, aim(e, [LM.x, 215, LM.z], 0.62)];
		}
	};
	const shots: Shot[] = [
		wide,
		{
			// Old quarter: a dolly ten metres above a street with no flying lanes, between brick,
			// flag signs and steam, turned a little to the right so the street runs away on the left.
			name: 'oldQuarter',
			d: 11,
			still: 0.95,
			at(u) {
				const e: Vec3 = [-158 + 116 * u, 10 + 1.5 * u, -153.5];
				return [e, [e[0] + 30, 10.5, e[2] + 9]];
			}
		},
		{
			// Chase: behind a car of the lane above the roofs, to its side and a little higher,
			// turning around it. The car is the one that is 380 m south of the landmark at the cut.
			name: 'chase',
			d: 10,
			still: 0.5,
			at(u, t, t0) {
				if (!chase) return wide.at(u, t, t0);
				const south = (z: number) => Math.abs(wrapD(z + t0 * chase.speed, LM.z - 380));
				const z0 = chase.z.reduce((best, z) => (south(z) < south(best) ? z : best));
				const cz = z0 + t * chase.speed;
				const e: Vec3 = [chase.x + 8 + 5 * u, 246 + 2 * u, cz - 20 + 9 * u];
				return [e, aim(e, [chase.x, 236, cz + 3], 0.42)];
			}
		},
		{
			// Industrial zone: a dolly along the street its chimneys line, heading west under their
			// plumes, with the northern row on the left and the sheds below. No monorail here, the
			// flying lanes of this street run at 76 m and the ones it crosses at 44 m or more.
			name: 'industrial',
			d: 12,
			still: 0.5,
			at(u) {
				const e: Vec3 = [372 - 150 * u, 25 + 3 * u, R / 2];
				return [e, [e[0] - 100, 38, e[2] - 8]];
			}
		},
		{
			// Rise: from below along the landmark, up to its crown.
			name: 'rise',
			d: 11,
			still: 0.9,
			at(u) {
				const e: Vec3 = [-90 + 6 * u, 206 + 120 * u, 302 - 8 * u];
				return [e, aim(e, [LM.x, 250 + 90 * u, LM.z], 0.5)];
			}
		},
		{
			// Straight down: above the second core, on its streets and traffic.
			name: 'down',
			d: 10,
			still: 0.5,
			at(u) {
				const e: Vec3 = [520, 330, 660 + 150 * u];
				return [e, [430, 30, e[2] + 110]];
			}
		},
		{
			// Between the towers: along a street with no flying lanes, at 88 m, between one height
			// of traffic and the next, up to the megastructure that closes it, kept on the left.
			name: 'towers',
			d: 11,
			still: 0.1,
			at(u) {
				const e: Vec3 = [5 * P + R / 2 + 0.8 * Math.sin(u * 3), 88, 150 + 290 * u];
				return [e, [e[0] - 28, 94, e[2] + 100]];
			}
		},
		{
			// Blimp: from under its bow, in the low corridor it flies in, looking back at its belly;
			// then the camera pulls ahead and shows all of it. The corridor is clear from 106 to
			// 152 m across the whole city: the lanes at 100 m below, the blimp above.
			name: 'blimp',
			d: 12,
			still: 0.3,
			at(u, t) {
				const bx = blimpX + t * blimpSpeed;
				const e: Vec3 = [bx + 34 + 64 * u, 122 + 6 * u, blimpZ + 2 - 3 * u];
				return [e, aim(e, [bx + 6, blimpY - 3, blimpZ], 0.4)];
			}
		},
		{
			// Crown: a tight arc around the horns, the blades and the ring, under the clouds.
			name: 'crown',
			d: 10,
			still: 0.5,
			at(u) {
				const a = -2.4 + 0.9 * u;
				const e: Vec3 = [LM.x + Math.cos(a) * 135, 372 + 14 * u, LM.z + Math.sin(a) * 135];
				return [e, aim(e, [LM.x, 350, LM.z], 0.5)];
			}
		}
	];
	const loop = shots.reduce((n, shot) => n + shot.d, 0);
	// Outskirts: from above a low block far from both cores, a slow look around at roofs and
	// street lamps going into the fog. Not in the loop: it is the shot of a page that is not
	// there.
	const outskirts: Shot = {
		name: 'outskirts',
		d: 14,
		still: 0.5,
		at(u) {
			const e: Vec3 = [16 * P + R + 14, 44 + 8 * u, 34 * P + R + 14];
			const a = 0.4 + 1.0 * u;
			return [e, [e[0] + Math.cos(a) * 200, 20, e[2] + Math.sin(a) * 200]];
		}
	};
	const byName = new Map([...shots, outskirts].map((shot) => [shot.name, shot]));
	// The held shot and the scene time it went on air at.
	let onAir: { name: ShotName; since: number } | null = null;

	return {
		/**
		 * The frame on air at scene time `t`, in seconds. With `hold` the one shot of that name
		 * stays on air instead of the loop: it fades in from black when it starts, and a page
		 * change that keeps it finds it where it was.
		 */
		frame(t: number, hold?: ShotName | null): Frame {
			const held = hold ? byName.get(hold) : undefined;
			if (!held) {
				onAir = null;
				let sec = ((t % loop) + loop) % loop;
				let k = 0;
				while (sec >= shots[k].d) sec -= shots[k++].d;
				const shot = shots[k];
				const [eye, target] = shot.at(sec / shot.d, t, t - sec);
				const f = Math.min(1, sec / CUT, (shot.d - sec) / CUT);
				return { eye, target, fade: f * f * (3 - 2 * f) };
			}
			if (onAir?.name !== held.name) onAir = { name: held.name, since: onAirSince(held.name, t) };
			const sec = t - onAir.since;
			const [eye, target] = held.at(swing(sec, held.d), t, onAir.since);
			const f = Math.min(1, sec / CUT);
			return { eye, target, fade: f * f * (3 - 2 * f) };
		},
		/**
		 * One frame that stands still, for reduced motion: the long shot with the landmark in, or
		 * the frame that stands for the shot of the page.
		 */
		still(hold?: ShotName | null): Frame {
			const shot = (hold && byName.get(hold)) || wide;
			const [eye, target] = shot.at(shot.still, 0, 0);
			return { eye, target, fade: 1 };
		}
	};
}

/**
 * Where a held shot is along its movement, 0 to 1, `sec` seconds after it went on air: back
 * and forth between its ends, easing at each, so it never cuts and never stops for long.
 */
function swing(sec: number, d: number) {
	const half = d * HOLD_STRETCH;
	return 0.5 - 0.5 * Math.cos(Math.PI * (sec / half + HOLD_LEAD));
}
