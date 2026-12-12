/**
 * The city's camera: a director that cuts between composed shots, in a loop. Each shot has a
 * movement of its own at a constant speed, so a cut finds it already moving, and the cut is a
 * short fade through black on the exposure: one scene per frame, never two blended.
 *
 * Where the shots fly: above 246 m there is nothing but the landmark (roofs stop at 218 m plus
 * their machines, the top lanes run at 236 m); lower down only along streets with no flying
 * lanes and no monorail, or over a block checked by hand. The two that follow something move
 * to a new place on every loop, because the traffic does not repeat: both stay where the
 * whole city is clear, above the roofs or in the corridor the blimp flies in.
 */
import { LM, P, R, wrapD, type World } from './world';

export type Vec3 = [number, number, number];

/** Vertical field of view, in radians. */
export const FOV = (55 * Math.PI) / 180;

/** Seconds of fade to black, out of a shot and into the next. */
const CUT = 0.3;

/** What the renderer needs for a frame: where the camera is, what it looks at, how much light. */
export interface Frame {
	eye: Vec3;
	target: Vec3;
	/** 0 on a cut, 1 once the shot is in. */
	fade: number;
}

/** The shots, by name: what `direction.ts` picks from. */
export type ShotName =
	'wide' | 'oldQuarter' | 'chase' | 'industrial' | 'rise' | 'down' | 'towers' | 'blimp' | 'crown';

interface Shot {
	name: ShotName;
	/** Seconds. */
	d: number;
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
			// flag signs and steam.
			name: 'oldQuarter',
			d: 11,
			at(u) {
				const e: Vec3 = [-158 + 116 * u, 10 + 1.5 * u, -153.5];
				return [e, [e[0] + 30, 10.5, -151]];
			}
		},
		{
			// Chase: behind a car of the lane above the roofs, to its side and a little higher,
			// turning around it. The car is the one that is 380 m south of the landmark at the cut.
			name: 'chase',
			d: 10,
			at(u, t, t0) {
				if (!chase) return wide.at(u, t, t0);
				const south = (z: number) => Math.abs(wrapD(z + t0 * chase.speed, LM.z - 380));
				const z0 = chase.z.reduce((best, z) => (south(z) < south(best) ? z : best));
				const cz = z0 + t * chase.speed;
				const e: Vec3 = [chase.x + 8 + 5 * u, 246 + 2 * u, cz - 20 + 9 * u];
				return [e, aim(e, [chase.x, 236, cz + 3], 0.3)];
			}
		},
		{
			// Industrial zone: a pan from west to north above the chimneys, sliding sideways.
			name: 'industrial',
			d: 11,
			at(u) {
				const e: Vec3 = [350 - 76 * u, 124, -70 + 34 * u];
				const a = 3.5 - 1.4 * u;
				return [e, [e[0] + Math.cos(a) * 200, 62, e[2] + Math.sin(a) * 200]];
			}
		},
		{
			// Rise: from below along the landmark, up to its crown.
			name: 'rise',
			d: 11,
			at(u) {
				const e: Vec3 = [-90 + 6 * u, 206 + 120 * u, 302 - 8 * u];
				return [e, aim(e, [LM.x, 250 + 90 * u, LM.z], 0.5)];
			}
		},
		{
			// Straight down: above the second core, on its streets and traffic.
			name: 'down',
			d: 10,
			at(u) {
				const e: Vec3 = [520, 330, 660 + 150 * u];
				return [e, [430, 30, e[2] + 110]];
			}
		},
		{
			// Between the towers: along a street with no flying lanes, at 88 m, between one height
			// of traffic and the next, up to the megastructure that closes it.
			name: 'towers',
			d: 11,
			at(u) {
				const e: Vec3 = [5 * P + R / 2 + 0.8 * Math.sin(u * 3), 88, 150 + 290 * u];
				return [e, [e[0], 94, e[2] + 100]];
			}
		},
		{
			// Blimp: from under its bow, in the low corridor it flies in, looking back at its belly;
			// then the camera pulls ahead and shows all of it. The corridor is clear from 106 to
			// 152 m across the whole city: the lanes at 100 m below, the blimp above.
			name: 'blimp',
			d: 12,
			at(u, t) {
				const bx = blimpX + t * blimpSpeed;
				const e: Vec3 = [bx + 34 + 64 * u, 122 + 6 * u, blimpZ + 2 - 3 * u];
				return [e, aim(e, [bx + 6, blimpY - 3, blimpZ], 0.25)];
			}
		},
		{
			// Crown: a tight arc around the horns, the blades and the ring, under the clouds.
			name: 'crown',
			d: 10,
			at(u) {
				const a = -2.4 + 0.9 * u;
				const e: Vec3 = [LM.x + Math.cos(a) * 135, 372 + 14 * u, LM.z + Math.sin(a) * 135];
				return [e, aim(e, [LM.x, 350, LM.z], 0.5)];
			}
		}
	];
	const loop = shots.reduce((n, shot) => n + shot.d, 0);

	return {
		/**
		 * The frame on air at scene time `t`, in seconds. With `hold` the one shot of that name
		 * repeats instead of the loop: the seam for a camera that follows the page.
		 */
		frame(t: number, hold?: ShotName | null): Frame {
			const held = hold ? shots.find((shot) => shot.name === hold) : undefined;
			const span = held ? held.d : loop;
			let sec = ((t % span) + span) % span;
			let k = 0;
			if (!held) while (sec >= shots[k].d) sec -= shots[k++].d;
			const shot = held ?? shots[k];
			const [eye, target] = shot.at(sec / shot.d, t, t - sec);
			const f = Math.min(1, sec / CUT, (shot.d - sec) / CUT);
			return { eye, target, fade: f * f * (3 - 2 * f) };
		},
		/** One frame that stands still, for reduced motion: the long shot, the landmark in. */
		still(): Frame {
			const [eye, target] = wide.at(0.85, 0, 0);
			return { eye, target, fade: 1 };
		}
	};
}
