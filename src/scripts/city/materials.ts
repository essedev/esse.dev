/**
 * The surfaces: GLSL the facade, ground and screen shaders call on the color they computed,
 * before the fog. Four materials live here, each behind its switch (flags.ts) and each
 * returning the color as it came while the switch is off:
 *
 * - `glass`: curtain walls mirror the sky with its clouds and the street in front of them,
 *   by Fresnel: a mirror at a grazing angle, a window seen head on.
 * - `grime`: stains, rain streaks under sills and parapets, dirt at the foot of the walls,
 *   rust and a rough sheen on the metal of sheds, tanks and chimneys.
 * - `wetAsphalt`: puddles and damp asphalt that mirror the lights of the frame before
 *   (signs, headlights, lamps), stirred by drops when it rains.
 * - `ledPixels`: screens made of diodes with dark gaps and, closer, their three subpixels.
 *
 * The chunks are pasted after the shader's own helpers, so they can use what shaders.ts
 * declares before them: `uCam`, `uTime`, `uFogCol`, `uViewProj`, `uPxK`, `h13`, `glowAt`,
 * `flag`, and in the facade shader the instance's varyings, `signCol` and the palette
 * uniforms. What a material needs from inside a shader's `main` is handed over by a setter
 * (`facadeBay`, `groundWet`, `screenLed`): those calls are the only lines shaders.ts owes to
 * this file.
 *
 * Every detail fades into its mean as it gets smaller than a pixel, so nothing shimmers far
 * away, and no color is written here but the rust: the rest comes from the palette.
 */

/** Value noise on the sky's own hash, so the clouds a glass mirrors are the sky's. */
const NOISE = `
float mH2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float mVn(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(mH2(i), mH2(i + vec2(1.0, 0.0)), f.x), mix(mH2(i + vec2(0.0, 1.0)), mH2(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

/**
 * Facades, and everything else made of cubes and cylinders. `c` the color, `p` the world
 * position, `n` the normal, `kind` what the solid is (see world.ts), `emit` 1 where it is a
 * light, `dist` the metres from the camera. `facadeBay` is called by a building's wall with
 * its window grid: how much of the pixel is window, how much that window is glass, the size
 * of a bay and the window's box inside it.
 */
export const FACADE_MATERIAL =
	NOISE +
	`
float mWin = 0.0, mGlass = 0.0;
vec2 mBay = vec2(3.0, 3.4);
vec4 mBox = vec4(0.2, 0.8, 0.25, 0.8);
void facadeBay(float win, float glass, vec2 bay, vec4 box) { mWin = win; mGlass = glass; mBay = bay; mBox = box; }

// What a pane mirrors along r: the sky with the clouds of the sky shader, and below it the
// street's other side, a wall of windows and signs 26 m away that slides as the eye moves.
// foot is the size of a pixel on what is mirrored, in metres.
vec3 glassEnv(vec3 r, vec3 p, vec3 n, float foot) {
	vec3 hor = uFogCol * 1.2 + glowAt(p.xz + r.xz * 90.0) * 0.55;
	vec3 c = mix(hor, uZenith * 1.5, smoothstep(-0.05, 0.5, r.y));
	if (r.y > 0.02) {
		float tt = (520.0 - p.y) / r.y;
		vec2 cp = p.xz + r.xz * tt;
		float cn = mVn(cp * 0.0016 + uTime * 0.012) * 0.6 + mVn(cp * 0.0043 - uTime * 0.017) * 0.3 + mVn(cp * 0.011) * 0.1;
		float dens = smoothstep(0.36, 0.64, cn) * exp(-tt * 0.0003) * smoothstep(0.02, 0.09, r.y);
		c = mix(c, (uFogCol * 0.9 + glowAt(cp) * 1.1) * (0.45 + 0.9 * mVn(cp * 0.0052 + 3.0)), dens * 0.85);
	}
	float t = 26.0 / max(dot(r, n), 0.08);
	vec3 H = p + r * t;
	float a = dot(H, vec3(-n.z, 0.0, n.x));
	float top = 16.0 + 95.0 * pow(h13(vec3(floor(a / 34.0), floor(dot(p, n) / 40.0), 5.0)), 2.0);
	if (H.y < top) {
		vec3 gl = glowAt(H.xz);
		vec2 wg = vec2(a / 2.8, H.y / 3.4), wf = fract(wg);
		float hw = h13(vec3(floor(wg), 3.0));
		float win = step(0.2, wf.x) * step(wf.x, 0.8) * step(0.25, wf.y) * step(wf.y, 0.8) * step(0.72, hw);
		vec3 wcol = mix(uWinA, uWinB, step(0.5, fract(hw * 31.0))) * (0.35 + 0.8 * fract(hw * 17.0));
		vec3 fac = uWall * 0.5 + gl * 0.25 * exp(-max(H.y, 0.0) / 14.0) + wcol * mix(0.09, win, 1.0 - smoothstep(0.35, 0.9, foot / 2.8));
		vec2 sg = vec2(a / 17.0, H.y / 11.0), sf = fract(sg);
		float hs = h13(vec3(floor(sg), 11.0));
		float sign = step(0.66, hs) * step(0.18, sf.x) * step(sf.x, 0.82) * step(0.25, sf.y) * step(sf.y, 0.75) * step(H.y, 46.0);
		sign *= smoothstep(0.04, 0.3, dot(gl, vec3(0.6))) * (0.55 + 0.45 * step(0.5, fract(sf.y * 5.0 + hs * 7.0)));
		fac += sign * signCol(floor(fract(hs * 13.0) * 3.0)) * 1.5 * (1.0 - smoothstep(1.0, 3.0, foot / 2.2) * 0.6);
		c = mix(hor, fac, exp(-t * 0.006));
	}
	return c;
}

vec3 facadeMaterial(vec3 c, vec3 p, vec3 n, float kind, float emit, float dist) {
	bool glassOn = flag(F_GLASS), grimeOn = flag(F_GRIME);
	if (!glassOn && !grimeOn) return c;
	bool house = kind < 0.5 || abs(kind - 5.0) < 0.5;
	bool side = abs(n.y) < 0.5;
	bool cylr = uCyl > 0.5;
	float style = vX.w, sd = vSeed.x;
	vec3 V = (p - uCam) / dist;
	vec3 T = cylr ? vec3(-n.z, 0.0, n.x) : abs(n.x) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
	float u = cylr ? (atan(n.z, n.x) + 3.1416) * vSize.x * 0.5 : abs(n.x) > 0.5 ? vLocal.z : vLocal.x;
	float ly = vLocal.y, wy = p.y;
	float cosV = clamp(-dot(V, n), 0.03, 1.0);
	float px = dist * uPxK, pu = px / max(cosV, 0.2);
	// Lights stay as they are: a sign is neither dirty nor a mirror.
	float dark = 1.0 - smoothstep(0.3, 0.8, emit);

	if (glassOn && house && side && mGlass > 0.0) {
		// Each pane sits a touch off the plane of the wall: the mirrored street breaks at the
		// mullions, as on a real curtain wall. Far away the panes average out.
		vec2 pane = floor(vec2(u, wy) / mBay);
		float pr = h13(vec3(pane, sd * 91.0));
		float flat_ = smoothstep(0.25, 0.7, pu / mBay.x);
		vec3 nP = normalize(n + (T * (pr - 0.5) + vec3(0.0, fract(pr * 17.3) - 0.5, 0.0)) * 0.1 * (1.0 - flat_));
		float cosP = clamp(-dot(V, nP), 0.0, 1.0);
		float F = 0.1 + 0.9 * pow(1.0 - cosP, 2.5);
		float t = 26.0 / max(dot(reflect(V, nP), n), 0.08);
		vec3 env = glassEnv(reflect(V, nP), p, n, (dist + t) * uPxK);
		float k = mWin * mGlass * dark;
		c = c * (1.0 - k * F * 0.85) + env * F * k * 1.6;
	}

	if (grimeOn && dark > 0.0) {
		// Sheds, tanks, roof units and chimneys are metal; beams, pylons and bridges rust a little.
		bool metal = (house && style > 5.5 && style < 6.5) || kind > 15.5 || (kind > 11.5 && kind < 12.5);
		bool steel = (kind > 1.5 && kind < 2.5) || (kind > 5.5 && kind < 6.5) || (kind > 10.5 && kind < 11.5);
		bool wall = house && mGlass < 0.5;
		if (side && (wall || metal || steel)) {
			float fine = 1.0 - smoothstep(0.06, 0.2, pu);
			float mid = 1.0 - smoothstep(0.4, 1.4, pu);
			float wallK = dark * (house ? 1.0 - mWin : 1.0);
			vec2 q = vec2(u, wy);
			// Stains a few metres wide, lighter and darker.
			float b = mVn(q * 0.16 + sd * 31.0) * 0.65 + mVn(q * vec2(0.6, 0.35) + sd * 7.0) * 0.35;
			float g = mix(0.92, 0.64 + 0.58 * b, mid);
			// Rain runs down from the top edge, each run as long as its column wants.
			float dTop = vSize.y - ly;
			float len = 1.5 + 12.0 * mVn(vec2(u * 0.3, sd * 5.0 + 4.0));
			float run = smoothstep(0.42, 0.75, mVn(vec2(u * 2.6, sd * 9.0))) * exp(-dTop / len);
			g *= 1.0 - 0.5 * mix(0.3 * exp(-dTop / 7.0), run, fine);
			// And from under each sill, most at its two ends.
			if (wall && fine > 0.0 && wy > mBay.y) {
				vec2 f = fract(q / mBay);
				float below = f.y < mBox.z ? mBox.z - f.y : f.y > mBox.w ? mBox.z + 1.0 - f.y : -1.0;
				float xs = (f.x - mBox.x) / max(mBox.y - mBox.x, 0.05);
				if (below >= 0.0 && xs > 0.0 && xs < 1.0) {
					float hw = h13(vec3(floor(u / mBay.x), floor(wy / mBay.y) + step(mBox.w, f.y), sd * 3.0));
					float ends = max(exp(-xs * xs * 90.0), exp(-(1.0 - xs) * (1.0 - xs) * 90.0));
					float s = (0.2 + 0.8 * ends + 0.5 * mVn(vec2(u * 7.0, floor(wy / mBay.y) * 3.7 + sd))) * exp(-below * mBay.y / (0.4 + 1.3 * hw));
					g *= 1.0 - 0.55 * min(s, 1.0) * fine * step(0.25, hw);
				}
			}
			// The foot of a wall takes the splashes of the street.
			g *= mix(0.6 + 0.3 * b, 1.0, smoothstep(0.2, 3.0, wy));
			c = mix(c, c * g, wallK);
			if (metal || steel) {
				float rn = mVn(q * vec2(0.5, 0.28) + sd * 17.0) * 0.6 + mVn(q * 1.7 + 3.0) * 0.4;
				float rust = smoothstep(0.58, 0.8, rn + 0.35 * run + 0.2 * (1.0 - smoothstep(0.0, 2.5, wy)));
				rust = mix(0.15, rust, mid) * (metal ? 0.8 : 0.45) * wallK;
				c = mix(c, c * vec3(1.5, 0.82, 0.42), rust);
				if (metal) {
					// A rough sheen: the light of the street smeared along the sheet, bent by the
					// corrugation of a shed while its ribs are wider than a pixel.
					float rib = house ? cos(u * 7.854) * (1.0 - smoothstep(0.12, 0.3, pu)) : 0.0;
					vec3 nC = normalize(n + T * rib * 0.45);
					vec3 r = reflect(V, nC);
					float F = 0.06 + 0.5 * pow(1.0 - clamp(-dot(V, nC), 0.0, 1.0), 3.0);
					vec3 env = mix(uFogCol * 1.2 + glowAt(p.xz + r.xz * 40.0) * 0.9, uZenith * 1.5, smoothstep(0.0, 0.7, r.y));
					float brushed = mix(1.0, 0.55 + 0.9 * mVn(q * vec2(3.0, 0.4) + 9.0), mid);
					c += env * F * brushed * (wallK - rust) * 1.3;
				}
			}
		} else if (n.y > 0.5 && house) {
			// A roof: stains, and shallow pools that mirror the sky.
			vec2 q = vLocal.xz;
			float mid = (1.0 - smoothstep(0.4, 1.4, pu)) * dark;
			float b = mVn(q * 0.22 + sd * 13.0) * 0.6 + mVn(q * 0.9 + 5.0) * 0.4;
			c = mix(c, c * (0.58 + 0.75 * b), mid);
			float pool = smoothstep(0.6, 0.68, mVn(q * 0.13 + sd * 3.0)) * mid;
			float F = 0.04 + 0.96 * pow(1.0 - cosV, 4.0);
			c = mix(c, c * 0.6 + (uFogCol + glowAt(p.xz + V.xz * 60.0) * 0.6) * F, pool);
		}
	}
	return c;
}
`;

/**
 * The ground. `road` is 1 on asphalt and 0 on a block, `rain` the rain from 0 to 1. `groundWet`
 * is called by the street first, with how much it mirrors. `uPrev` is
 * the bloom of the frame before (renderer.ts binds it): every light of the scene, already
 * soft, to look up where a mirrored ray lands on the screen.
 */
export const GROUND_MATERIAL =
	NOISE +
	`
uniform sampler2D uPrev;
vec3 prevLight(vec3 q) {
	vec4 cl = uViewProj * vec4(q, 1.0);
	vec2 uv = cl.xy / max(cl.w, 1e-3) * 0.5 + 0.5;
	vec2 e = min(uv, 1.0 - uv);
	float k = step(0.0, cl.w) * smoothstep(0.0, 0.05, min(e.x, e.y));
	// Capped: a reflection is in the next frame's bloom too, and must not feed itself.
	return min(texture(uPrev, clamp(uv, 0.0, 1.0)).rgb, vec3(2.5)) * k;
}
float mPud = 0.0;
// Called by a street on how much it mirrors, before it adds the sky and the houses: the mirror
// gathers in the puddles, where the asphalt dips (wider when it rains), and the rest goes dull.
float groundWet(float wet, vec3 p, float rain, float dist) {
	if (!flag(F_WET_ASPHALT)) return wet;
	float foot = dist * uPxK / max((uCam.y - p.y) / dist, 0.05);
	float n = mVn(p.xz * 0.2) * 0.6 + mVn(p.xz * 0.57 + 7.0) * 0.4;
	float level = 0.57 - 0.1 * rain;
	mPud = smoothstep(level, level + 0.025 + foot * 0.06, n);
	return mix(wet, mix(0.22, 1.25, mPud), 1.0 - smoothstep(160.0, 460.0, dist));
}
vec3 groundMaterial(vec3 c, vec3 p, float road, float rain, float dist) {
	if (!flag(F_WET_ASPHALT)) return c;
	float nearK = 1.0 - smoothstep(160.0, 460.0, dist);
	if (nearK <= 0.0) return c;
	vec3 v = (p - uCam) / dist;
	// A pixel's length along the ground, in metres.
	float foot = dist * uPxK / max(-v.y, 0.05);
	float pud = mPud;
	vec3 r = vec3(v.x, -v.y, v.z);
	// The water is never quite still, and each drop of rain leaves its ring.
	float drop = 0.0;
	vec2 bend = vec2(sin(p.z * 1.7 + p.x * 0.9 + uTime * 1.3), sin(p.x * 1.3 - p.z * 0.7 - uTime * 1.1)) * 0.006;
	if (rain > 0.0) {
		float rings = 1.0 - smoothstep(0.1, 0.35, foot);
		if (rings > 0.0) {
			vec2 g = p.xz / 1.3, id = floor(g);
			vec2 f = fract(g) - 0.5 - (vec2(h13(vec3(id, 5.0)), h13(vec3(id, 6.0))) - 0.5) * 0.5;
			float ph = fract(uTime * 1.1 + h13(vec3(id, 3.0)));
			float d = length(f) - ph * 0.55;
			float ring = sin(d * 42.0) * smoothstep(0.1, 0.0, abs(d)) * (1.0 - ph) * rings * rain;
			bend += normalize(f + 1e-4) * ring * 0.1;
			drop = max(ring, 0.0);
		}
		bend += vec2(sin(p.z * 4.3 - p.x * 2.9 + uTime * 5.0), sin(p.x * 3.7 + p.z * 4.9 - uTime * 4.1)) * 0.012 * rain * (1.0 - smoothstep(0.3, 1.0, foot));
	}
	// Damp asphalt is rough: its grain scatters the mirror where a grain is wider than a pixel.
	float grain = (1.0 - smoothstep(0.04, 0.2, foot)) * (1.0 - pud);
	vec2 gr = vec2(mVn(p.xz * 11.0) + mVn(p.xz * 27.0), mVn(p.zx * 11.0 + 5.0) + mVn(p.zx * 27.0 + 5.0)) - 1.0;
	r.xz += bend + gr * 0.07 * grain;
	c *= 1.0 + gr.x * 0.22 * grain * road;
	float ry = max(r.y, 0.04);
	// The lights along the mirrored ray: five heights from a headlight's to a tall sign's,
	// each moved a little inside its band so that a lamp draws a streak, not five dots.
	float j = 0.25 + 0.5 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
	// Only what outshines the ground under the ray counts: most rays land on more asphalt, and
	// the asphalt's own glow, mirrored again frame after frame, would feed itself.
	vec3 own = prevLight(p) * 0.9 + 0.01;
	vec3 refl = vec3(0.0);
	for (int i = 0; i < 5; i++) {
		float h = 0.4 * pow(175.0, (float(i) + j) / 5.0);
		float t = h / ry;
		refl += max(prevLight(p + r * t) - own, 0.0) * (1.0 - smoothstep(220.0, 480.0, t));
	}
	float F = 0.1 + 0.9 * pow(1.0 - clamp(r.y, 0.0, 1.0), 4.0);
	float damp = 0.3 * (0.6 + 0.8 * mix(0.5, mVn(p.xz * 2.3), 1.0 - smoothstep(0.2, 0.8, foot)));
	float k = mix(damp, 1.0, pud) * (0.4 + 0.6 * road) * nearK;
	// Water is darker than the asphalt around it, until something lights it.
	c *= 1.0 - 0.18 * pud * nearK;
	c += refl * F * k * 0.5;
	c += pud * nearK * drop * (uFogCol + glowAt(p.xz) * 0.6) * 0.5;
	return c;
}
`;

/**
 * The LED screens of billboards, facades and blimps. `c` is the lit color of the pixel, `uv`
 * the position on the screen from 0 to 1, `cell` the LED it falls in. `screenLed` takes the
 * mask the screen drew its cells with and the position in cells: with the switch on it hands
 * back the mask's mean, and the diodes are drawn here instead, two by two in a cell.
 */
export const SCREEN_MATERIAL = `
vec2 mLed = vec2(0.0);
float screenLed(float led, vec2 g) { mLed = g; return flag(F_LED_PIXELS) ? 0.55 : led; }
vec3 screenMaterial(vec3 c, vec2 uv, vec2 cell, float dist) {
	if (!flag(F_LED_PIXELS)) return c;
	vec2 d = mLed * 2.0;
	vec2 w = fwidth(d);
	// Diodes per pixel: past half of one the grid cannot be drawn, and well before that it is
	// already its mean, so no moire.
	float fp = max(w.x, w.y);
	vec2 f = fract(d);
	vec2 e = smoothstep(0.14 - w * 0.5, 0.14 + w * 0.5, f) * (1.0 - smoothstep(0.86 - w * 0.5, 0.86 + w * 0.5, f));
	float dots = 1.0 - smoothstep(0.26, 0.5, fp);
	float mask = mix(0.5184, e.x * e.y, dots);
	// The three subpixels of a diode, side by side, when one is several pixels wide.
	float sx = (f.x - 0.14) / 0.72 * 3.0;
	vec3 sub = vec3(1.0 - smoothstep(0.8, 1.0, sx), smoothstep(1.0, 1.2, sx) * (1.0 - smoothstep(1.8, 2.0, sx)), smoothstep(2.0, 2.2, sx));
	sub = mix(vec3(1.0), 0.35 + sub * 2.1, 1.0 - smoothstep(0.05, 0.14, fp));
	// The cabinets a screen is assembled from never match exactly.
	float cab = 0.93 + 0.14 * h13(vec3(floor(mLed / 7.0), 4.0));
	return c * (mask / 0.5184) * sub * cab;
}
`;
