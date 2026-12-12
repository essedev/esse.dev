/**
 * The city's shaders (GLSL ES 3.00), written by hand: no library, since the CSP wants no
 * external script. One fragment shader draws every solid: the instance's kind picks what a box
 * is (building, antenna, monorail beam, wagon, bridge, billboard, flying car, sign, awning,
 * roof unit, chimney, crown blade, crown ring, tank) and, for a building, its style picks the
 * facade (concrete, curtain glass, stepped tower with pilasters, louvred slab, brick, ribbon
 * windows, shed, megastructure, the landmark tower). Windows are fake rooms behind the glass
 * (interior mapping), signs and screens show invented glyphs, never a word or a brand.
 *
 * Shared pieces: HEAD wraps positions around the camera, because the city repeats every `uL`
 * metres, and holds the height fog and the two values the sky sets (`uLit`, the share of
 * windows lit, and `uCloud`, the cloud cover: environment.ts); FRAG reads the light the
 * districts put in the air (`uAir`, a 80x80 table) and mixes the fog with it; SCREEN_FN is the LED screen of billboards
 * and blimps. Three seams take GLSL from other modules: the facade and ground shaders pass
 * their color through `facadeMaterial` and `groundMaterial` (materials.ts) before the fog, a
 * screen passes its program through `screenContent` (screens.ts) and `screenMaterial`; all of
 * them can read the feature switches with `flag(F_...)` (flags.ts). The materials also get
 * what they need from inside a `main` through `facadeBay`, `groundWet` and `screenLed`. Every shader writes
 * the color and, in alpha, the distance, which the bloom weighs the fog with.
 *
 * Ported from docs/concepts/concept-z-citta-banco.html, scene A only.
 */
import { FLAG_GLSL } from './flags';
import { FACADE_MATERIAL, GROUND_MATERIAL, SCREEN_MATERIAL } from './materials';
import { SCREEN_CONTENT } from './screens';

const HEAD =
	`#version 300 es
precision highp float;
uniform mat4 uViewProj;
uniform vec3 uCam;
uniform float uL, uTime, uFog, uFar, uAirK, uPxK, uLit, uCloud;
uniform vec3 uFogCol;
vec3 wrapXZ(vec3 p) {
	p.x -= uL * floor((p.x - uCam.x) / uL + 0.5);
	p.z -= uL * floor((p.z - uCam.z) / uL + 0.5);
	return p;
}
float fogA(vec3 p) {
	vec3 v = p - uCam;
	float d = length(v), dy = v.y / 90.0;
	float h0 = exp(-max(uCam.y, 0.0) / 90.0), h1 = exp(-max(p.y, 0.0) / 90.0);
	float hf = abs(dy) < 0.02 ? h0 : (h0 - h1) / dy;
	float edge = max(length(v.xz) - 430.0, 0.0) / 170.0;
	return 1.0 - exp(-pow(d * uFog * 0.0022, 1.6) * (0.22 + 0.95 * hf) - edge * edge);
}
float h13(vec3 p) {
	p = fract(p * vec3(0.1031, 0.1030, 0.0973));
	p += dot(p, p.yxz + 33.33);
	return fract((p.x + p.y) * p.z);
}
` + FLAG_GLSL;

const FRAG = `
uniform sampler2D uAir;
uniform vec3 uGlow0, uGlow1, uGlow2, uGlow3;
vec3 glowAt(vec2 xz) {
	vec4 a = texture(uAir, xz / uL);
	return a.r * uGlow0 + a.g * uGlow1 + a.b * uGlow2 + a.a * uGlow3;
}
vec3 fogMix(vec3 c, vec3 p) {
	vec3 m = mix(p, uCam, 0.35);
	float low = exp(-max(m.y, 0.0) / 80.0);
	vec3 fc = uFogCol + (glowAt(p.xz) * 0.6 + glowAt(m.xz) * 0.4) * low * uAirK * exp(-length(p.xz - uCam.xz) / 600.0);
	return mix(c, fc, fogA(p));
}
`;

const SCREEN_FN =
	SCREEN_CONTENT +
	SCREEN_MATERIAL +
	`
vec3 screenTex(vec2 uv, float seed, float aspect, float dist, vec3 c0, vec3 c1, vec3 c2) {
	float rows = 14.0;
	vec2 g = vec2(uv.x * rows * aspect, uv.y * rows);
	vec2 cell = floor(g), f = fract(g);
	float led = step(0.14, f.x) * step(f.x, 0.86) * step(0.14, f.y) * step(f.y, 0.86);
	led = mix(led, 0.55, smoothstep(40.0, 150.0, dist));
	led = screenLed(led, g);
	float prog = floor(fract(seed * 7.31 + floor(uTime * 0.09 + seed * 3.0) * 0.37) * 3.0);
	float on; vec3 col;
	if (prog < 0.5) {
		float x = cell.x + floor(uTime * 7.0 + seed * 50.0);
		float ch = floor(x / 5.0), cx = mod(x, 5.0), cy = cell.y - 3.0;
		on = step(cx, 3.5) * step(0.0, cy) * step(cy, 7.5) * step(0.42, h13(vec3(ch * 3.1 + abs(cx - 1.5), cy, seed * 91.0)));
		on *= step(0.18, h13(vec3(ch, 7.0, seed * 13.0)));
		col = c0;
	} else if (prog < 1.5) {
		float hh = h13(vec3(floor(cell.x / 3.0), floor(uTime * 5.0), seed * 13.0)) * rows * 0.9;
		on = step(cell.y, hh) * step(0.5, mod(cell.x, 3.0));
		col = mix(c1, c2, cell.y / rows);
	} else {
		float d = fract((cell.x + cell.y) / 12.0 - uTime * 0.45);
		on = step(d, 0.45);
		col = mix(c0, c1, step(0.5, fract(cell.x / (rows * aspect) + uTime * 0.07)));
	}
	return screenMaterial(screenContent(col * on * led, uv, seed, aspect, c0, c1, c2), uv, cell, dist);
}
`;

export const BUILD_VS =
	HEAD +
	`
invariant gl_Position;
layout(location=0) in vec3 aV;
layout(location=1) in vec3 aN;
layout(location=2) in vec3 aPos;
layout(location=3) in vec3 aSize;
layout(location=4) in vec4 aSeed;
layout(location=5) in vec4 aX;
out vec3 vLocal; out vec3 vN; out vec3 vSize; out vec4 vSeed; out vec3 vW; out vec4 vX;
void main() {
	vec3 p = aPos;
	if (aX.z > 1.5) p.x += uTime * aX.x; else if (aX.z > 0.5) p.z += uTime * aX.x;
	vec3 base = wrapXZ(p);
	vec3 v = aV;
	v.xz *= 1.0 - aX.y * aV.y;
	vec3 w = base + v * aSize;
	vLocal = (aV + vec3(0.5, 0.0, 0.5)) * aSize;
	vN = aN; vSize = aSize; vSeed = aSeed; vX = aX; vW = w;
	gl_Position = uViewProj * vec4(w, 1.0);
}`;

export const DEPTH_FS = `#version 300 es
precision highp float;
void main() {}`;

export const BUILD_FS =
	HEAD +
	FRAG +
	SCREEN_FN +
	`
in vec3 vLocal; in vec3 vN; in vec3 vSize; in vec4 vSeed; in vec3 vW; in vec4 vX;
uniform vec3 uWall, uWinA, uWinB, uSign0, uSign1, uSign2, uHead, uTail, uLamp, uBlink, uCrown, uZenith;
uniform float uCyl;
uniform vec2 uLM;
layout(location=0) out vec4 o;
layout(location=1) out vec4 o1;
vec3 signCol(float i) { return i < 0.5 ? uSign0 : i < 1.5 ? uSign1 : uSign2; }
vec3 envCol(vec3 r, vec3 p) {
	vec3 hor = uFogCol * 1.2 + glowAt(p.xz + r.xz * 90.0) * 0.55;
	vec3 c = mix(hor, uZenith * 1.5, smoothstep(-0.05, 0.5, r.y));
	c = mix(c, uWall * 0.6 + glowAt(p.xz + r.xz * 40.0) * 0.4, smoothstep(0.0, -0.35, r.y));
	vec2 g = vec2(atan(r.z, r.x) * 28.0, r.y * 40.0);
	float l = step(0.86, h13(vec3(floor(g), 3.0))) * step(abs(r.y - 0.02), 0.22);
	return c + l * mix(uWinA, uWinB, h13(vec3(floor(g), 9.0))) * 0.5;
}
float room(vec2 f, vec3 d, float rr) {
	vec3 p = vec3(f * 2.0 - 1.0, -1.0);
	d.xy += vec2(1e-4);
	vec2 t2 = (sign(d.xy) - p.xy) / d.xy;
	float tz = 2.4 / d.z;
	float t = min(min(t2.x, t2.y), tz);
	vec3 h = p + d * t;
	float b;
	if (tz <= t) b = 0.72 + 0.4 * step(0.55, h13(vec3(floor(h.x * 1.5 + rr * 9.0), floor(h.y * 1.2), rr * 71.0))) - 0.32 * step(h.y, -0.3) * step(0.4, fract(h.x * 0.9 + rr * 5.0));
	else if (t2.y <= t) b = h.y > 0.0 ? 0.8 + 0.6 * step(abs(fract(h.z * 0.9) - 0.5), 0.2) : 0.38;
	else b = 0.6;
	return b * mix(1.0, 0.6, clamp((h.z + 1.0) / 2.4, 0.0, 1.0));
}
` +
	FACADE_MATERIAL +
	`
void main() {
	vec3 n = normalize(vN);
	float kind = vSeed.w, style = vX.w, sd = vSeed.x;
	bool cyl = uCyl > 0.5;
	bool house = kind < 0.5 || abs(kind - 5.0) < 0.5;
	float face = n.x > 0.5 ? 0.0 : n.x < -0.5 ? 1.0 : n.z > 0.5 ? 2.0 : 3.0;
	float shade = abs(n.x) > 0.5 ? (n.x > 0.0 ? 0.36 : 1.0) : (n.z > 0.0 ? 0.5 : 0.7);
	if (cyl) { face = 0.0; shade = 0.36 + 0.64 * clamp(0.5 - 0.5 * (n.x * 0.85 + n.z * 0.5), 0.0, 1.0); }
	vec3 V = normalize(vW - uCam);
	float dist = length(vW - uCam);
	float px = dist * uPxK;
	float wy = vW.y, ly = vLocal.y;
	vec3 glow = glowAt(vW.xz);
	vec3 c;
	float edgeD;
	float emit = 0.0;
	bool endF = vX.z > 1.5 ? abs(n.x) > 0.5 : abs(n.z) > 0.5;
	if (abs(n.y) > 0.5) {
		vec2 q = vLocal.xz;
		vec2 cq = q - vSize.xz * 0.5;
		edgeD = cyl ? vSize.x * 0.5 - length(cq) : min(min(q.x, vSize.x - q.x), min(q.y, vSize.z - q.y));
		float rimH = 1.0 - smoothstep(0.0, 2.6, edgeD);
		if (n.y < 0.0) {
c = uWall * 0.7 + uFogCol * 0.07 + glow * 0.03;
if (kind > 7.5 && kind < 8.5) {
	vec2 uq = abs(q / vSize.xz - 0.5);
	float th = 1.0 - smoothstep(0.15, 0.55, length((uq - vec2(0.27, 0.3)) * vSize.xz));
	c += signCol(vSeed.z) * 2.2 * th;
	emit = th * 0.5;
} else if (house && style > 6.5) {
	float ln = step(0.44, abs(fract(q.x / 6.5) - 0.5));
	c += ln * (style > 7.5 ? uCrown : uLamp) * 1.6;
	emit = ln;
} else if (kind > 9.5 && kind < 10.5) c = uWinA * 0.45;
else if (kind > 13.5 && kind < 14.5) { c = uWall + uCrown * (rimH * 2.6 + 0.12); emit = rimH; }
		} else {
c = uWall * 1.1 + uFogCol * 0.04 + glow * 0.05;
float across = vX.z > 1.5 ? q.y - vSize.z * 0.5 : q.x - vSize.x * 0.5;
if (house) {
	float rs = fract(sd * 23.7);
	c *= 1.0 + 0.7 * step(edgeD, 0.45);
	if (style > 5.5 && style < 6.5) {
		float st = fract(q.x / 6.0);
		c *= 0.7 + 0.7 * st;
		float sk = step(st, 0.1) * step(1.5, edgeD) * step(0.35, h13(vec3(floor(q.x / 6.0), 1.0, sd * 9.0)));
		c += sk * mix(uWinB, uWinA, 0.3) * 0.5;
		emit = sk * 0.5;
	} else if (style > 6.5) {
		vec2 gq = abs(fract(q / 8.0) - 0.5);
		float ln = step(0.46, max(gq.x, gq.y)) * step(1.0, edgeD);
		c += ln * (style > 7.5 ? uCrown : signCol(floor(fract(sd * 47.0) * 3.0))) * 0.5;
	} else if (min(vSize.x, vSize.z) > 9.0 && rs < 0.25 && style > 0.5 && style < 3.5 && vSize.y > 40.0) {
		float r0 = min(min(vSize.x, vSize.z) * 0.34, 7.0);
		float ring = 1.0 - smoothstep(0.0, 0.45, abs(length(cq) - r0));
		float dots = 0.35 + 0.65 * step(0.5, fract(atan(cq.y, cq.x) * 1.9099 + uTime * 0.4));
		c += ring * dots * signCol(floor(rs * 10.0)) * 1.3;
		c += (1.0 - smoothstep(0.0, 0.5, min(abs(cq.x), abs(cq.y)))) * step(length(cq), r0 * 0.55) * uFogCol * 0.5;
		emit = step(0.6, ring * dots);
	} else {
		float hh = h13(vec3(floor(q / 2.6), sd * 17.0));
		c *= 0.8 + 0.6 * step(0.74, hh) * step(1.2, edgeD);
		vec2 sq = abs(fract(q / 2.6) - 0.5);
		float sk = step(0.955, hh) * step(1.5, edgeD) * step(max(sq.x, sq.y), 0.3);
		c = mix(c, mix(uWinA, uWinB, step(0.5, fract(hh * 31.0))) * 0.8, sk);
		emit = sk * 0.5;
	}
} else if (abs(kind - 3.0) < 0.5) {
	c = uWall * 2.0 + uFogCol * 0.05;
	c += step(abs(across), 0.22) * uSign0 * 0.9;
} else if (kind > 7.5 && kind < 8.5) {
	float along = vX.z > 1.5 ? q.x / vSize.x : q.y / vSize.z;
	float wid = vX.z > 1.5 ? vSize.z : vSize.x;
	c = uWall * 2.4 + uFogCol * 0.08;
	c = mix(c, uWall * 0.4, step(abs(across), 0.3 * wid));
	if (vX.w > 2.5) {
		float bar = step(abs(along - 0.5), 0.07);
		float ph = step(0.5, fract(uTime * 2.2 + sd * 3.0));
		float on = across < 0.0 ? ph : 1.0 - ph;
		c += bar * on * (across < 0.0 ? uBlink : uWinB) * 5.0;
		emit = bar * on;
	} else if (vX.w > 1.5) c += step(0.88, fract(along * 4.0)) * step(0.36 * wid, abs(across)) * uLamp * 1.2;
} else if (kind > 9.5 && kind < 10.5) {
	float al = vSize.x > vSize.z ? q.x : q.y;
	c = mix(signCol(vSeed.z) * 0.1, uWall * 2.2, step(0.5, fract(al / 1.3))) + glow * 0.05;
} else if (kind > 10.5 && kind < 11.5) {
	c = uWall * 1.5 + glow * 0.02;
	if (vX.w > 0.5 && vX.w < 1.5) c *= 0.55 + 0.45 * step(0.28, abs(length(cq) / max(min(vSize.x, vSize.z), 0.1) - 0.3));
} else if (kind > 11.5 && kind < 12.5) {
	c = uWall * 0.4 + uLamp * 0.5 * (1.0 - smoothstep(0.0, 0.8, length(cq)));
} else if (kind > 12.5 && kind < 13.5) { c = uCrown * 2.6; emit = 1.0; }
else if (kind > 13.5 && kind < 14.5) { c = uWall + uCrown * (rimH * 2.6 + 0.12); emit = rimH; }
else if (kind > 15.5) c = uWall * 1.9 + glow * 0.02;
		}
	} else {
		float u = abs(n.x) > 0.5 ? vLocal.z : vLocal.x;
		float fw = abs(n.x) > 0.5 ? vSize.z : vSize.x;
		vec3 T = abs(n.x) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
		if (cyl) {
float rad = vSize.x * 0.5;
fw = 6.2832 * rad;
u = (atan(n.z, n.x) + 3.1416) * rad;
T = vec3(-n.z, 0.0, n.x);
		}
		vec3 dT = vec3(dot(V, T), V.y, max(-dot(V, n), 0.03));
		float pu = px / max(dT.z, 0.2), py = px * 1.3;
		float ao = 0.3 + 0.7 * smoothstep(0.0, 9.0, wy);
		vec3 spill = glow * exp(-wy / 14.0) * ao * 0.9;
		float hk = 0.7 + 0.5 * clamp(wy / 160.0, 0.0, 1.0);
		edgeD = cyl ? vSize.y - ly : min(min(u, fw - u), vSize.y - ly);
		c = uWall * shade * hk * (0.5 + 0.5 * ao) + uFogCol * 0.03 * shade + uWall * spill * 10.0;
		if (house) {
float fh = 3.4, ww = 2.8, x0 = 0.2, x1 = 0.8, y0 = 0.26, y1 = 0.8, matK = 1.0, glass = 0.0;
float v1 = fract(sd * 5.3), v2 = fract(sd * 11.7);
vec3 wallC = uWall;
bool fins = style > 2.5 && style < 3.5;
bool brick = style > 3.5 && style < 4.5;
bool shed = style > 5.5 && style < 6.5;
if (style < 0.5) { ww = 2.4 + 1.6 * v1; fh = 3.2 + 0.5 * v2; x0 = 0.18; x1 = 0.82; y0 = 0.28; y1 = 0.78; matK = 1.25; }
else if (style < 1.5) { ww = 1.5 + 1.5 * v1; fh = 3.6 + 0.6 * v2; x0 = 0.04; x1 = 0.96; y0 = 0.16; y1 = 0.97; matK = 0.5; glass = 1.0; }
else if (style < 2.5) { ww = 3.0 + v1; fh = 3.5; x0 = 0.38; x1 = 0.84; y0 = 0.1; y1 = 0.8; matK = 1.9; }
else if (fins) { ww = 1.5 + 0.5 * v1; fh = 3.8; x0 = 0.0; x1 = 1.0; y0 = 0.2; y1 = 0.92; matK = 1.1; }
else if (brick) { ww = 2.5 + 0.9 * v1; fh = 3.1 + 0.4 * v2; x0 = 0.3; x1 = 0.7; y0 = 0.3; y1 = 0.82; matK = 1.5; wallC = mix(uWall, uLamp * vec3(0.07, 0.052, 0.042), 0.55); }
else if (style < 5.5) { ww = 5.2; fh = 3.3 + 0.5 * v2; x0 = 0.0; x1 = 1.0; y0 = 0.42; y1 = 0.84; matK = 1.6; }
else if (shed) { ww = 3.0; fh = 4.0; x0 = 0.1; x1 = 0.9; y0 = 0.5; y1 = 0.85; }
else if (style < 7.5) { ww = 1.7; fh = 3.4; x0 = 0.06; x1 = 0.94; y0 = 0.2; y1 = 0.9; matK = 0.8; glass = 0.6; }
else { ww = 1.3; fh = 3.9; x0 = 0.05; x1 = 0.95; y0 = 0.14; y1 = 0.96; matK = 0.5; glass = 1.0; }
wallC *= matK;
vec3 wall = wallC * shade * hk * (0.5 + 0.5 * ao) * 1.5 + uFogCol * 0.05 * shade * matK + wallC * spill * 16.0;
wall *= 0.78 + 0.3 * sin(u * 0.21 + sd * 40.0 + sin(wy * 0.045) * 2.0) * sin(wy * 0.07 + sd * 9.0) + 0.14 * step(0.5, fract(sin(floor(u / (ww * 3.0)) * 12.9898 + floor(wy / (fh * 4.0)) * 78.233 + sd) * 43758.5453));
float fl = floor(wy / fh), bay = floor(u / ww);
vec2 f = vec2(fract(u / ww), fract(wy / fh));
float axp = pu / ww, ayp = py / fh;
float farK = smoothstep(0.25, 0.7, max(axp, ayp));
float nearW = 1.0 - smoothstep(0.02, 0.1, ayp);
float r = h13(vec3(fl, bay + face * 97.0, sd * 331.0));
float rf = h13(vec3(fl, face * 13.0 + 5.0, sd * 77.0));
float inWin, finSide = 0.0, cover = (x1 - x0) * (y1 - y0);
if (fins) {
	float tanA = dT.x / dT.z;
	float sh = clamp(abs(tanA) * 0.8, 0.0, 1.0);
	inWin = smoothstep(sh - axp, sh + axp, tanA > 0.0 ? f.x : 1.0 - f.x);
	finSide = 1.0 - inWin;
	cover = (1.0 - sh) * (y1 - y0);
	r = h13(vec3(fl, floor(bay / 5.0) + face * 97.0, sd * 331.0));
} else inWin = smoothstep(x0 - axp, x0 + axp, f.x) * (1.0 - smoothstep(x1 - axp, x1 + axp, f.x));
float r2 = fract(r * 17.3), r3 = fract(r * 41.7);
inWin *= smoothstep(y0 - ayp, y0 + ayp, f.y) * (1.0 - smoothstep(y1 - ayp, y1 + ayp, f.y));
inWin = mix(inWin, cover, farK);
float mg = cyl ? 0.0 : ww * 0.5;
inWin *= step(1.0, fl) * step(mg, u) * step(u, fw - mg) * step(wy + fh * (1.0 - f.y), wy - ly + vSize.y + 0.01);
if (style > 4.5 && style < 5.5) inWin *= step(0.16, h13(vec3(bay, 3.0, sd * 19.0)));
float pl = vSeed.y * (0.35 + 1.3 * rf);
if (glass > 0.5 || fins) pl = mix(pl * 0.6, 0.95, step(0.82, rf));
if (shed) pl = (ly > vSize.y - 6.0 && ly < vSize.y - 1.0) ? 0.75 : 0.0;
if (style > 7.5) pl *= 0.5;
pl = min(pl, 1.0) * uLit;
float lit = step(1.0 - pl, r);
float sw = step(0.985, h13(vec3(bay, fl, sd * 7.0)));
lit = mix(lit, step(0.5, fract(uTime * 0.04 + r * 9.0)), sw);
lit = mix(lit, pl, farK * 0.6);
vec3 wc = mix(uWinA, uWinB, smoothstep(0.35, 0.65, fract(sd * 13.7 + (rf - 0.5) * 0.5 + (r2 - 0.5) * 0.25)));
wc = mix(wc, signCol(floor(r3 * 3.0)), step(0.94, r2) * 0.85);
wc *= 0.3 + 0.9 * r3;
vec2 g = clamp(vec2((f.x - x0) / (x1 - x0), (f.y - y0) / (y1 - y0)), 0.0, 1.0);
float nearK = 1.0 - smoothstep(0.03, 0.12, max(axp, ayp));
float inner = 0.8;
if (nearK > 0.0) {
	float rm = room(g, vec3(dT.x / (ww * (x1 - x0) * 0.5), dT.y / (fh * (y1 - y0) * 0.5), dT.z / 1.3), r);
	float blind = step(0.55, r3) * fract(r3 * 7.0) * 0.9;
	rm = mix(rm, 0.66 + 0.1 * step(0.5, fract(g.y * 16.0)), step(1.0 - blind, g.y));
	if (style < 0.5 || brick) rm *= 1.0 - 0.75 * step(abs(g.x - 0.5), 0.03);
	inner = mix(0.8, rm, nearK);
}
vec3 nP = normalize(n + (T * (r2 - 0.5) + vec3(0.0, r3 - 0.5, 0.0)) * 0.07 * glass * (1.0 - farK));
float fres = 0.06 + 0.94 * pow(1.0 - dT.z, 3.0);
vec3 winC = envCol(reflect(V, nP), vW) * fres * (0.55 + 0.45 * glass) + lit * wc * inner * (1.0 - 0.2 * glass);
wall *= 1.0 - 0.2 * step(f.y, 0.07) * nearW;
if (style > 1.5 && style < 2.5) {
	float pier = 1.0 - smoothstep(x0 - 0.06 - axp, x0 - 0.06 + axp, f.x);
	wall *= 0.75 + 0.6 * pier;
	if (wy - ly > 1.0) wall += wallC * uLamp * 6.0 * exp(-ly / (5.0 + 0.12 * vSize.y)) * (0.4 + 0.6 * pier);
}
if (brick) wall *= 1.0 - 0.14 * step(fract(wy / 0.6), 0.2) * nearW;
if (shed) wall *= 1.0 - 0.14 * step(0.5, fract(u / 0.8)) * nearW;
if (shed || (brick && v2 > 0.55)) {
	float lu = (fract(u / 9.0 + v1) - 0.5) * 9.0, ld = min(7.5, vSize.y - 1.0) - wy;
	float cone = step(0.0, ld) * exp(-lu * lu / (0.3 + ld * ld * 0.3)) * exp(-ld / 5.0);
	wall += wallC * uLamp * 14.0 * cone;
	float bulb = step(abs(ld + 0.15), 0.22) * step(abs(lu), 0.3);
	wall += bulb * uLamp * 2.5;
	emit = bulb;
}
c = mix(wall, winC, inWin);
facadeBay(inWin, glass, vec2(ww, fh), vec4(x0, x1, y0, y1));
emit = max(emit, inWin * lit * 0.5);
if (fins) {
	c = mix(c, wall * 1.3 + lit * wc * 0.14, finSide * step(1.0, fl));
	c = mix(c, wall * 2.2, (1.0 - smoothstep(0.04, 0.04 + axp * 2.0, min(f.x, 1.0 - f.x))) * nearW);
}
if (brick) c = mix(c, wall * 1.7, step(vSize.y - ly, 0.8));
if (style > 6.5 && style < 7.5) {
	vec2 mq = abs(fract(vec2(u, wy) / 17.0) - 0.5) * 17.0;
	float frame = step(7.7, max(mq.x, mq.y));
	c = mix(c, uWall * 0.5, frame);
	float ln = step(abs(mq.y - 7.45), 0.1) * step(mq.x, 7.4);
	c += ln * signCol(floor(fract(sd * 47.0) * 3.0)) * 0.9;
	float deck = step(3.5, mod(floor(wy / 17.0) + 1.0, 5.0)) * (1.0 - frame);
	float dots = step(0.8, fract(u / 3.4)) * step(abs(mq.y - 6.0), 0.25);
	c = mix(c, uWall * 0.35 + dots * uLamp * 2.0, deck);
	emit = max(emit * (1.0 - deck), max(ln, deck * dots));
}
if (style > 7.5) {
	float seam = fw > 30.0 ? 1.0 - smoothstep(0.8, 1.4, abs(u - fw * 0.5)) : 0.0;
	float gate = (fw < 30.0 && wy - ly < 1.0 && abs(n.x) > 0.5 && n.x * (vW.x - uLM.x) < 0.0) ? step(fract(u / 4.33), 0.14) : 0.0;
	float lob = step(abs(fract(wy / 52.6) - 0.5), 0.012);
	float eln = step(min(u, fw - u), 0.4);
	float pulse = 0.65 + 0.35 * sin(wy * 0.045 - uTime * 0.7);
	float g8 = max(max(seam * pulse, gate * 0.8), max(lob * 0.7, eln * 0.3));
	c = mix(c, uCrown * 2.4, g8);
	emit = max(emit, step(0.3, g8));
}
vec3 nc = signCol(floor(fract(sd * 47.0) * 3.0));
if (vSize.y > 24.0 && style < 3.5) {
	float crown = step(fract(sd * 31.0), 0.4) * step(vSize.y - ly, 0.9);
	float ne = cyl ? 0.0 : step(fract(sd * 59.0), 0.13) * step(min(u, fw - u), 0.3) * step(3.4, wy) * glass;
	float gl2 = max(crown, ne);
	c += gl2 * nc * 1.5;
	emit = max(emit, gl2);
}
if (brick && abs(face - floor(v2 * 4.0)) < 0.5 && vSize.y > 12.0) {
	float fu = (u - ww * (1.0 + floor(v1 * 2.0))) / 2.8;
	if (fu > 0.0 && fu < 1.0 && fl >= 1.0 && wy < vSize.y - 1.5) {
		float dgn = mod(fl, 2.0) < 0.5 ? fu : 1.0 - fu;
		float metal = max(step(f.y, 0.09), step(abs(f.y - 0.38), 0.025));
		metal = max(metal, step(abs(f.y - dgn * 0.9 - 0.05), 0.05));
		metal = max(metal, step(fu, 0.04) + step(0.96, fu));
		metal = min(metal, 1.0) * (1.0 - smoothstep(0.08, 0.3, ayp));
		c = mix(c, uWall * 0.3 + wallC * spill * 2.0, metal * 0.9);
		emit *= 1.0 - metal;
	}
}
if (wy < fh && wy - ly < 0.5 && !cyl && (style < 0.5 || (style > 3.5 && style < 5.5))) {
	float sb = floor(u / 5.5);
	vec2 sf = vec2(fract(u / 5.5), wy / fh);
	float sh = h13(vec3(sb, face, sd * 53.0));
	float open = step(0.35, sh) * step(1.0, u) * step(u, fw - 1.0);
	float gm = step(0.06, sf.x) * step(sf.x, 0.94) * step(0.12, sf.y) * step(sf.y, 0.72) * open;
	vec3 shopC = mix(mix(uWinA, uWinB, step(0.5, fract(sh * 7.0))), signCol(floor(fract(sh * 13.0) * 3.0)), step(0.7, fract(sh * 29.0)) * 0.6);
	c = mix(c, shopC * (0.7 + 0.6 * sf.y) * (1.0 - 0.6 * step(fract(sf.x * 3.0), 0.06)), gm);
	float fas = step(0.78, sf.y) * step(sf.y, 0.97) * step(0.1, sf.x) * step(sf.x, 0.9) * open;
	float on = step(0.5, h13(vec3(floor(vec2(u, wy) * 3.0), sd * 3.0)));
	c = mix(c, signCol(floor(fract(sh * 17.0) * 3.0)) * (0.1 + on * 1.5), fas);
	emit = max(emit, max(gm * 0.5, fas * on));
}
if (vSeed.z > 0.5 && !cyl) {
	float s = vSeed.z - 1.0;
	float shp = floor(s / 12.0);
	s -= 12.0 * shp;
	float sFace = mod(s, 4.0);
	float sc = floor(s / 4.0);
	if (abs(face - sFace) < 0.5) {
		vec3 sCol = signCol(sc);
		float fk = (0.8 + 0.2 * sin(uTime * 7.0 + sd * 40.0)) * step(0.04, fract(uTime * 0.13 + sd * 5.0));
		if (shp < 0.5) {
			float top = min(vSize.y * 0.6, 38.0);
			float du = abs(u - fw * 0.5);
			float inS = step(du, 1.3) * step(5.0, wy) * step(wy, top);
			float seg = step(fract(wy / 2.4), 0.7) * step(du, 0.85);
			c = mix(c, sCol * 0.12, inS) + inS * seg * sCol * 1.8 * fk;
			emit = max(emit, step(0.5, inS * seg * fk));
		} else if (shp < 1.5) {
			float bw = min(fw * 0.84, style > 6.5 ? 46.0 : 26.0), bh = bw * 0.46;
			float by = clamp(vSize.y * 0.45, 9.0, 58.0);
			vec2 buv = vec2((u - (fw - bw) * 0.5) / bw, (wy - by) / bh);
			if (buv.x > 0.0 && buv.x < 1.0 && buv.y > 0.0 && buv.y < 1.0 && by + bh < wy - ly + vSize.y) {
				vec3 sc3 = screenTex(buv, sd, bw / bh, dist, sCol, signCol(mod(sc + 1.0, 3.0)), signCol(mod(sc + 2.0, 3.0)));
				vec2 fr = min(buv, 1.0 - buv) * vec2(bw, bh);
				float frame = step(min(fr.x, fr.y), 0.25);
				c = mix(uWall * 0.25 + sc3 * 1.7, sCol * 0.5, frame);
				emit = max(frame, step(0.25, max(sc3.r, max(sc3.g, sc3.b))));
			}
		} else if (shp < 2.5) {
			float bh = 1.8, bw = min(fw * 0.8, 14.0);
			float by = clamp(vSize.y * (0.35 + 0.4 * v1), 5.0, 30.0);
			vec2 q = vec2((u - (fw - bw) * 0.5) / bh, (wy - by) / bh);
			if (q.x > 0.0 && q.x < bw / bh && q.y > 0.0 && q.y < 1.0) {
				vec2 gc = floor(q * 5.0);
				float ch = floor(gc.x / 6.0), cx = mod(gc.x, 6.0);
				float on = step(cx, 4.5) * step(0.5, gc.y) * step(gc.y, 3.5) * step(0.4, h13(vec3(ch * 3.1 + abs(cx - 2.0), gc.y, sd * 91.0)));
				c = sCol * 0.1 + on * sCol * 1.9 * fk;
				emit = max(emit, on);
			}
		} else if (shp < 3.5) {
			float r0 = min(fw * 0.3, 3.2);
			vec2 dq = vec2(u - fw * 0.5, wy - clamp(vSize.y * 0.6, 7.0, 40.0));
			float dd = length(dq);
			float on = max(1.0 - smoothstep(0.0, 0.28, abs(dd - r0)), step(dd, r0 * 0.6) * step(min(abs(dq.x), abs(dq.y)), r0 * 0.14));
			c = mix(c, sCol * 0.08, step(dd, r0 + 0.4)) + on * sCol * 1.9 * fk;
			emit = max(emit, step(0.5, on));
		} else {
			float du = abs(u - fw * 0.5);
			float inS = step(du, 1.4) * step(5.0, wy) * step(wy, min(vSize.y * 0.7, 30.0));
			float on = inS * step(fract((wy + du * 0.9) / 2.2 - uTime * 0.6), 0.35);
			c = mix(c, sCol * 0.1, inS) + on * sCol * 1.8;
			emit = max(emit, on);
		}
	}
}
		} else if (kind < 1.5) {
c = uWall * 1.2 * shade + glow * 0.02;
		} else if (kind < 2.5) {
c = uWall * shade * 1.7 + uFogCol * 0.04 + uWall * spill * 6.0;
		} else if (kind < 3.5) {
c = uWall * 2.2 * shade + uFogCol * 0.05;
if (endF) {
	float l = step(0.7, ly) * step(ly, 1.3) * step(0.45, abs(u - fw * 0.5)) * step(abs(u - fw * 0.5), 1.1);
	c += l * uHead * 1.6;
	emit = l;
} else {
	float win = step(1.3, ly) * step(ly, 2.6) * step(0.12, fract(u / 1.75));
	c = mix(c, uWinA * 1.25, win);
	c += step(abs(ly - 0.7), 0.12) * uSign0 * 1.2;
	emit = win * 0.5;
}
		} else if (kind < 6.5) {
float win = step(0.9, ly) * step(ly, 2.5) * step(0.1, fract(u / 2.2));
c = mix(c * 1.6, uWinB * 0.85, win);
emit = win * 0.5;
		} else if (kind < 7.5) {
if (fw > 2.0) {
	vec3 sc3 = screenTex(vec2(u / fw, ly / vSize.y), sd, fw / vSize.y, dist, signCol(vSeed.z), signCol(mod(vSeed.z + 1.0, 3.0)), signCol(mod(vSeed.z + 2.0, 3.0)));
	c = uWall * 0.25 + sc3 * 1.7;
	emit = step(0.25, max(sc3.r, max(sc3.g, sc3.b)));
}
		} else if (kind < 8.5) {
c = uWall * 2.4 * shade + uFogCol * 0.08;
if (endF) {
	float fwd = (vX.z > 1.5 ? n.x : n.z) * sign(vX.x);
	float l = step(0.3 * vSize.y, ly) * step(ly, 0.7 * vSize.y);
	c += l * (fwd > 0.0 ? uHead : uTail) * 2.0;
	emit = l;
} else {
	float l = step(abs(ly - 0.36 * vSize.y), 0.09);
	c += l * signCol(vSeed.z) * 1.4;
	c = mix(c, uWall * 0.4, step(0.6 * vSize.y, ly) * step(fw * 0.25, u) * step(u, fw * 0.75));
	emit = l * 0.5;
	if (vX.w > 2.5) {
		float ph = step(0.5, fract(uTime * 2.2 + sd * 3.0));
		float fb = step(0.86 * vSize.y, ly);
		c += fb * mix(uWinB, uBlink, ph) * 3.0;
		emit = max(emit, fb);
	} else if (vX.w > 1.5) {
		float mk = step(abs(ly - 0.8 * vSize.y), 0.08) * step(0.75, fract(u / 1.2));
		c += mk * uLamp * 2.0;
		emit = max(emit, mk);
	}
}
		} else if (kind < 9.5) {
vec3 sCol = signCol(vSeed.z);
float fk = (0.82 + 0.18 * sin(uTime * 6.0 + sd * 40.0)) * step(0.03, fract(uTime * 0.11 + sd * 5.0));
c = sCol * 0.12;
if (fw > 0.8) {
	vec2 q = vec2(u / fw, ly / fw);
	vec2 gc = floor(vec2(q.x * 5.0, fract(q.y) * 5.0));
	float on = step(0.5, gc.x) * step(gc.x, 3.5) * step(0.5, gc.y) * step(0.42, h13(vec3(floor(q.y) * 3.1 + abs(gc.x - 2.0), gc.y, sd * 91.0)));
	float fr = min(step(min(u, fw - u), 0.12) + step(min(ly, vSize.y - ly), 0.12), 1.0);
	c = sCol * 0.1 + (on * 1.9 + fr * 0.9) * sCol * fk;
	emit = max(on, fr);
}
		} else if (kind < 10.5) {
c = signCol(vSeed.z) * 0.14 + glow * 0.1;
		} else if (kind < 11.5) {
c = uWall * 1.5 * shade * (1.0 - 0.2 * step(0.5, fract(ly / 0.36)) * (1.0 - smoothstep(0.03, 0.1, py))) + glow * 0.02;
		} else if (kind < 12.5) {
float bands = step(vSize.y - 16.0, ly) * step(0.5, fract(ly / 4.0));
c = mix(uWall * 1.7, uBlink * 0.2 + uWall, bands) * shade + uWall * uLamp * 9.0 * exp(-ly / 12.0);
		} else if (kind < 13.5) {
float k = ly / vSize.y;
c = uCrown * (vX.w > 0.5 ? 0.5 + 0.9 * step(0.5, fract(ly / 9.0 - uTime * 0.25)) : 0.4 + 2.4 * k * sqrt(k));
emit = 1.0;
		} else if (kind < 14.5) {
c = uCrown * 2.6;
emit = 1.0;
		} else {
c = uWall * 2.0 * shade * (1.0 - 0.3 * step(fract(ly / 1.1), 0.12)) + uWall * spill * 4.0 + glow * 0.02;
		}
	}
	float ed = 1.0 - smoothstep(0.0, 0.4, edgeD);
	c += ed * uFogCol * 0.1 * (1.0 - smoothstep(0.1, 0.5, px));
	c = facadeMaterial(c, vW, n, kind, emit, dist);
	c = fogMix(c, vW);
	o = vec4(c, dist / uFar);
	o1 = vec4(n.y > 0.5 ? 0.6 : 0.4, 0.0, emit, 0.0);
}`;

export const GROUND_VS =
	HEAD +
	`
layout(location=0) in vec2 aC;
out vec3 vW;
void main() {
	vec3 w = vec3(uCam.x + aC.x * uFar, 0.0, uCam.z + aC.y * uFar);
	vW = w;
	gl_Position = uViewProj * vec4(w, 1.0);
}`;

export const GROUND_FS =
	HEAD +
	FRAG +
	`
in vec3 vW;
uniform vec3 uWall, uLamp, uWinA, uWinB, uZenith, uCrown;
uniform float uP, uR, uRain;
uniform vec2 uLM;
uniform sampler2D uLots;
layout(location=0) out vec4 o;
layout(location=1) out vec4 o1;
` +
	GROUND_MATERIAL +
	`
void main() {
	vec2 q = mod(vW.xz, uP);
	float rx = step(q.x, uR), rz = step(q.y, uR);
	float road = max(rx, rz);
	vec2 dc = abs(q - uR * 0.5);
	float dist = length(vW - uCam);
	float nearK = 1.0 - smoothstep(120.0, 380.0, dist);
	vec3 glow = glowAt(vW.xz);
	vec2 qb = min(q - uR, uP - q);
	float walk = 1.0 - smoothstep(0.4, 2.6, min(qb.x, qb.y));
	vec3 c = uWall * (0.3 + 0.5 * walk) + glow * 0.02 * walk;
	c = mix(c, uWall * 0.75, road);
	float side = rx * smoothstep(uR * 0.5 - 3.0, uR * 0.5, dc.x) + rz * smoothstep(uR * 0.5 - 3.0, uR * 0.5, dc.y);
	c += uLamp * 0.07 * min(side, 1.0) * road;
	float kerb = rx * (1.0 - rz) * smoothstep(uR * 0.5 - 0.9, uR * 0.5, dc.x) + rz * (1.0 - rx) * smoothstep(uR * 0.5 - 0.9, uR * 0.5, dc.y);
	c *= 1.0 - 0.45 * kerb;
	float dash = rx * (1.0 - rz) * step(dc.x, 0.15) * step(fract(vW.z / 6.0), 0.5)
		+ rz * (1.0 - rx) * step(dc.y, 0.15) * step(fract(vW.x / 6.0), 0.5);
	c += dash * uLamp * 0.1 * nearK;
	float zeb = rx * (1.0 - rz) * step(min(abs(q.y - uR - 2.2), abs(q.y - uP + 2.2)), 1.3) * step(0.5, fract(q.x / 1.1))
		+ rz * (1.0 - rx) * step(min(abs(q.x - uR - 2.2), abs(q.x - uP + 2.2)), 1.3) * step(0.5, fract(q.y / 1.1));
	c += zeb * (uLamp * 0.05 + uWall * 1.2) * nearK;
	vec2 dl = vW.xz - uLM;
	dl -= uL * floor(dl / uL + 0.5);
	float dlm = length(dl);
	float ring = step(abs(fract(dlm / 13.0) - 0.5), 0.035) * step(dlm, 72.0) * step(14.0, dlm);
	c += ring * uCrown * 0.6 * road;
	if (road > 0.5) {
		vec2 m = mod(vW.xz, uL);
		float pool = 0.0;
		if (rx > 0.5) {
vec2 a = vec2(q.x - 0.6, m.y - floor(m.y / 18.0 + 0.5) * 18.0);
vec2 b = vec2(q.x - uR + 0.6, m.y - floor((m.y - 9.0) / 18.0 + 0.5) * 18.0 - 9.0);
pool += exp(-dot(a, a) / 26.0) + exp(-dot(b, b) / 26.0);
		}
		if (rz > 0.5) {
vec2 a = vec2(q.y - 0.6, m.x - floor(m.x / 18.0 + 0.5) * 18.0);
vec2 b = vec2(q.y - uR + 0.6, m.x - floor((m.x - 9.0) / 18.0 + 0.5) * 18.0 - 9.0);
pool += exp(-dot(a, a) / 26.0) + exp(-dot(b, b) / 26.0);
		}
		c += uLamp * 0.3 * pool;
		c += uWall * glow * 12.0;
		float wet = 0.45 + 0.55 * smoothstep(-0.3, 0.5, sin(vW.x * 0.11 + sin(vW.z * 0.07) * 2.0) * sin(vW.z * 0.13 + sin(vW.x * 0.05) * 2.0));
		wet = mix(wet, 1.0, uRain * 0.6);
		wet = groundWet(wet, vW, uRain, dist);
		vec3 v = (vW - uCam) / dist;
		vec3 r = vec3(v.x, -v.y, v.z);
		float rip = 0.007 + 0.012 * uRain * nearK;
		r.xz += vec2(sin(vW.z * 1.7 + vW.x * 0.9 + uTime * 3.0 * uRain) + sin(vW.z * 4.3 - vW.x * 2.9), sin(vW.x * 1.3 - vW.z * 0.7) + sin(vW.x * 3.7 + vW.z * 4.9 - uTime * 2.3 * uRain)) * rip;
		float fres = 0.05 + 0.95 * pow(1.0 - clamp(r.y, 0.0, 1.0), 4.0);
		vec3 hor = uFogCol + glowAt(vW.xz + r.xz * 60.0) * 0.8;
		vec3 refl = mix(hor, uZenith, smoothstep(-0.02, 0.5, r.y)) + hor * 0.35 * exp(-abs(r.y) * 14.0);
		if (rx + rz < 1.5) {
bool alongZ = rx > 0.5;
float lat = alongZ ? q.x : q.y;
float rl = alongZ ? r.x : r.z;
float tH = (rl > 0.0 ? uR + 1.5 - lat : lat + 1.5) / max(abs(rl), 1e-3);
vec3 Q = vW + r * tH;
vec2 lp = Q.xz + (alongZ ? vec2(sign(rl) * 2.0, 0.0) : vec2(0.0, sign(rl) * 2.0));
vec2 bl = floor(lp / uP);
vec2 inb = clamp(floor((lp - bl * uP - uR) / ((uP - uR) * 0.5)), 0.0, 1.0);
vec4 lot = texelFetch(uLots, ivec2(mod(bl * 2.0 + inb, 80.0)), 0);
if (Q.y < lot.r * 400.0) {
	float al = alongZ ? Q.z : Q.x;
	float rr = h13(vec3(floor(Q.y / 3.4), floor(al / 2.8), lot.b * 331.0));
	float lit = step(1.0 - lot.g * uLit, rr);
	vec3 wc = mix(uWinA, uWinB, step(0.55, fract(rr * 7.0))) * (0.35 + 0.85 * fract(rr * 17.3));
	refl = mix(uWall * 0.4 + lit * wc * 0.7 + glow * 0.25 * exp(-Q.y / 14.0), hor, 1.0 - exp(-tH * 0.004));
}
		}
		c += refl * fres * 0.8 * wet;
		c += step(0.992, h13(vec3(floor(vW.xz * 1.6), floor(uTime * 14.0)))) * uRain * nearK * nearK * (hor + glow) * 0.6;
	}
	c = groundMaterial(c, vW, road, uRain, dist);
	c = fogMix(c, vW);
	float dxz = length(vW.xz - uCam.xz);
	float fk = smoothstep(430.0, 700.0, dxz) * exp(-dxz / 700.0) * (1.0 - smoothstep(1000.0, 1700.0, dxz));
	if (fk > 0.001) {
		float hh = h13(vec3(floor(vW.xz / 7.0), 5.0));
		float zone = 0.15 + 0.85 * smoothstep(0.3, 0.7, 0.5 + 0.5 * sin(vW.x * 0.004 + 1.0) * sin(vW.z * 0.005 + sin(vW.x * 0.002) * 2.0));
		float lane = rx * step(dc.x, 1.3) + rz * step(dc.y, 1.3);
		float n2 = 0.5 + 0.5 * sin(vW.x * 0.0043 + 2.0 + sin(vW.z * 0.0031) * 1.7);
		vec3 dcol = mix(mix(uGlow0, uGlow2, smoothstep(0.35, 0.65, n2)), uGlow1, smoothstep(0.55, 0.8, zone) * 0.7);
		c += (step(0.93, hh) * mix(uWinA, uWinB, step(0.5, fract(hh * 37.0))) * fract(hh * 91.0) * (1.0 - road) * 2.0 + min(lane, 1.0) * uLamp * 0.3) * zone * fk * 1.6;
		c += dcol * zone * zone * fk * 0.45;
	}
	o = vec4(c, min(dist / uFar, 1.0));
	o1 = vec4(road > 0.5 ? 0.25 : 0.2, 0.0, 0.0, 0.0);
}`;

export const SKY_VS = `#version 300 es
out vec2 vUv;
void main() {
	vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
	vUv = p;
	gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0);
}`;

export const SKY_FS =
	HEAD +
	FRAG +
	`
in vec2 vUv;
uniform mat4 uInv;
uniform vec3 uZenith, uCrown;
uniform vec2 uLM;
layout(location=0) out vec4 o;
layout(location=1) out vec4 o1;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
	vec4 w = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
	vec3 d = normalize(w.xyz / w.w - uCam);
	float t = d.y;
	// The cover moves the thresholds of both cloud layers: at 0.5 they are the composed ones.
	float cs = (0.5 - uCloud) * 0.7;
	vec2 dir = normalize(d.xz);
	vec3 hor = uFogCol + glowAt(uCam.xz + dir * 420.0) * 0.3 * uAirK;
	vec3 c = uZenith + (hor - uZenith) * exp(-max(t, 0.0) * 4.2);
	if (t > 0.012) {
		float tt = (1500.0 - uCam.y) / t;
		vec2 cp = uCam.xz + d.xz * tt;
		float n = vn(cp * 0.0005 + uTime * 0.004) * 0.65 + vn(cp * 0.0017) * 0.35;
		c = mix(c, uZenith * 3.0 + uFogCol * 0.3, smoothstep(0.42 + cs, 0.75 + cs, n) * 0.6 * exp(-tt * 0.00009));
		tt = (520.0 - uCam.y) / t;
		cp = uCam.xz + d.xz * tt;
		n = vn(cp * 0.0016 + uTime * 0.012) * 0.6 + vn(cp * 0.0043 - uTime * 0.017) * 0.3 + vn(cp * 0.011) * 0.1;
		float dens = smoothstep(0.36 + cs, 0.64 + cs, n) * exp(-tt * 0.0003) * smoothstep(0.012, 0.07, t);
		vec2 dl = cp - uLM;
		dl -= uL * floor(dl / uL + 0.5);
		vec3 under = uFogCol * 0.9 + glowAt(cp) * 1.1 * uAirK + uCrown * 0.55 * exp(-dot(dl, dl) / 32000.0);
		c = mix(c, under * (0.45 + 0.9 * vn(cp * 0.0052 + 3.0)), dens * 0.85);
	}
	float az = atan(d.x, d.z);
	float kh = smoothstep(-0.002, 0.04, t);
	float h1 = 0.012 + 0.03 * pow(h2(vec2(floor(az * 90.0), 1.0)), 3.0) + 0.05 * pow(h2(vec2(floor(az * 37.0 + 4.0), 7.0)), 5.0);
	float h0 = 0.02 + 0.05 * pow(h2(vec2(floor(az * 41.0 + 9.0), 3.0)), 2.5) + 0.13 * pow(h2(vec2(floor(az * 13.0 + 2.0), 5.0)), 7.0);
	if (t < h1) c = mix(c, hor * 0.86, 0.5 * kh);
	if (t < h0) {
		c = mix(c, hor * 0.62, 0.6 * kh);
		vec2 lg = floor(vec2(az * 520.0, t * 420.0));
		c += step(0.982, h2(lg)) * kh * (hor * 0.6 + vec3(0.03)) * (0.4 + 0.6 * h2(lg + 5.0));
	}
	c = mix(c, uFogCol, 1.0 - smoothstep(-0.03, 0.0, t));
	o = vec4(c, 1.0);
	o1 = vec4(0.0);
}`;

export const BLIMP_VS =
	HEAD +
	`
layout(location=0) in vec3 aV;
layout(location=1) in vec3 aN;
layout(location=2) in float aPart;
layout(location=3) in vec4 aI;
layout(location=4) in vec4 aJ;
out vec3 vL; out vec3 vN; out float vPart; out float vSeed; out float vDist; out vec3 vWp;
void main() {
	vec3 base = aI.xyz;
	vec3 v = aV * aJ.y;
	vec3 n = aN;
	if (aI.w > 0.5) { base.x += uTime * aJ.x; v = vec3(v.z, v.y, -v.x); n = vec3(n.z, n.y, -n.x); }
	else base.z += uTime * aJ.x;
	base = wrapXZ(base);
	base.y += sin(uTime * 0.3 + aJ.z * 6.0) * 1.5;
	vec3 w = base + v;
	vL = aV; vN = n; vPart = aPart; vSeed = aJ.z;
	vDist = length(w - uCam); vWp = w;
	gl_Position = uViewProj * vec4(w, 1.0);
}`;

export const BLIMP_FS =
	HEAD +
	FRAG +
	SCREEN_FN +
	`
in vec3 vL; in vec3 vN; in float vPart; in float vSeed; in float vDist; in vec3 vWp;
uniform vec3 uWall, uWinA, uSign0, uSign1, uSign2, uHead, uBlink;
layout(location=0) out vec4 o;
layout(location=1) out vec4 o1;
float spot(vec3 p, float r) { return 1.0 - smoothstep(r * 0.4, r, length(vL - p)); }
void main() {
	vec3 n = normalize(vN);
	float emit = 0.0;
	vec3 c = uWall * (1.5 + 0.7 * n.y) + (uFogCol * 0.5 + glowAt(vWp.xz) * 0.5) * (0.06 + 0.45 * max(-n.y, 0.0));
	float blink = step(fract(uTime * 0.8 + vSeed), 0.12);
	if (vPart < 0.5) {
		c *= 0.86 + 0.14 * step(0.06, fract(vL.z / 7.0));
		vec2 suv = vec2((vL.z + 21.0) / 38.0, (vL.y + 5.2) / 10.4);
		if (abs(vL.x) > 3.5 && suv.x > 0.0 && suv.x < 1.0 && suv.y > 0.0 && suv.y < 1.0) {
if (vL.x < 0.0) suv.x = 1.0 - suv.x;
vec3 s = screenTex(suv, vSeed, 38.0 / 10.4, vDist * 0.6, uSign0, uSign1, uSign2);
vec2 fr = min(suv, 1.0 - suv) * vec2(38.0, 10.4);
float frame = step(min(fr.x, fr.y), 0.3);
c = mix(uWall * 0.3 + s * 1.9, uSign0 * 0.6, frame);
emit = max(frame, step(0.25, max(s.r, max(s.g, s.b))));
		}
		vec2 buv = vec2((vL.z + 30.0) / 22.0, (vL.x + 4.5) / 9.0);
		if (n.y < -0.55 && buv.x > 0.0 && buv.x < 1.0 && buv.y > 0.0 && buv.y < 1.0) {
vec3 s = screenTex(buv, vSeed + 0.31, 22.0 / 9.0, vDist * 0.6, uSign1, uSign2, uSign0);
c = uWall * 0.3 + s * 1.9;
emit = step(0.25, max(s.r, max(s.g, s.b)));
		}
		float run = step(abs(vL.y + 7.0), 0.3) * step(abs(vL.z), 24.0) * step(0.66, fract(vL.z / 3.0 - uTime * 0.8));
		c += run * uSign2 * 2.0;
		float nose = spot(vec3(0.0, 0.0, 35.0), 2.2);
		float belly = spot(vec3(0.0, -7.4, 20.0), 1.6) * blink;
		float topL = spot(vec3(0.0, 10.0, 0.0), 1.6) * step(fract(uTime * 0.8 + vSeed + 0.5), 0.12);
		c += nose * uHead * 3.0 + belly * uHead * 4.0 + topL * uBlink * 4.0;
		emit = max(emit, max(run, max(nose, max(belly, topL))));
	} else if (vPart < 1.5) {
		c = uWall * 1.3 + uFogCol * 0.1;
		float tip = step(12.2, max(abs(vL.x), abs(vL.y))) * step(vL.z, -31.0) * blink;
		c += tip * uBlink * 4.0;
		emit = tip;
	} else {
		float win = step(abs(vL.y + 11.3), 0.55) * step(0.2, fract(vL.z / 1.6)) * step(abs(n.y), 0.5);
		c = mix(c, uWinA * 1.3, win);
		emit = win * 0.5;
	}
	c = fogMix(c, vWp);
	o = vec4(c, vDist / uFar);
	o1 = vec4(0.4, 0.0, emit, 0.0);
}`;

export const POINT_VS =
	HEAD +
	`
layout(location=0) in vec4 aA;
layout(location=1) in vec4 aB;
uniform float uPx;
uniform vec3 uLamp, uHead, uTail, uBlink, uWinB;
out vec3 vC;
void main() {
	vec3 p;
	float kind = aB.z;
	if (kind > 3.5 && kind < 4.5) {
		float a = aB.x * 6.2832 + uTime * aB.y;
		float r = aA.z * (1.0 + 0.3 * sin(a * 3.1 + aA.w * 20.0));
		p = vec3(aA.x + cos(a) * r, aB.w + sin(a * 2.3 + aA.w * 30.0) * 5.0, aA.y + sin(a) * r);
	} else if ((kind > 1.5 && kind < 2.5) || (kind > 4.5 && kind < 5.5)) p = vec3(aA.y, aB.w, aA.z);
	else {
		float s = mod(aB.x + uTime * aB.y * aA.w, uL);
		p = aA.x < 0.5 ? vec3(aA.y + aA.z, aB.w, s) : vec3(s, aB.w, aA.y + aA.z);
	}
	p = wrapXZ(p);
	float d = length(p - uCam);
	float size = kind < 0.5 ? 1.2 : kind < 1.5 ? 1.4 : kind < 2.5 ? 2.6 : kind < 3.5 ? 2.4 : kind < 4.5 ? 0.9 : 3.2;
	gl_PointSize = clamp(size * uPx / d, 1.5, kind > 2.5 ? 26.0 : 16.0);
	vec3 col;
	if (kind < 0.5) col = uLamp * 0.8;
	else if (kind < 1.5) col = (aA.w > 0.0 ? uHead : uTail) * 1.2;
	else if (kind < 2.5) col = uBlink * 2.0 * step(fract(uTime * 0.7 + aB.x), 0.18);
	else if (kind < 3.5) col = uHead * 0.9;
	else if (kind < 4.5) col = mix(uHead, uBlink, step(0.7, aA.w)) * (0.5 + 0.5 * step(fract(uTime * 1.3 + aA.w * 7.0), 0.6));
	else if (kind < 5.5) col = uLamp * (1.6 + 0.8 * sin(uTime * 9.0 + aB.x * 40.0) * sin(uTime * 5.3 + aB.x * 9.0));
	else col = mix(uWinB, uBlink, step(0.5, fract(uTime * 2.2 + aB.x * 0.01))) * 2.4;
	vC = col * (1.0 - fogA(p));
	gl_Position = uViewProj * vec4(p, 1.0);
}`;

export const POINT_FS = `#version 300 es
precision highp float;
in vec3 vC;
layout(location=0) out vec4 o;
layout(location=1) out vec4 o1;
void main() {
	float d = length(gl_PointCoord - 0.5) * 2.0;
	float a = clamp(1.0 - d, 0.0, 1.0);
	o = vec4(vC * a * a * 1.6, 0.0);
	o1 = vec4(0.0, a * a * dot(vC, vec3(0.33)) * 2.0, 0.0, 0.0);
}`;

export const RIBBON_VS =
	HEAD +
	`
layout(location=0) in vec2 aQ;
layout(location=1) in vec4 aA;
layout(location=2) in vec4 aB;
uniform float uPx;
uniform vec3 uSign0, uSign1, uSign2, uHead, uCrown;
out vec3 vC; out vec2 vQ; out float vK;
void main() {
	vec3 p, dir, col;
	float len, w0, w1, minPx;
	float k = aB.z;
	if (k > 9.5) {
		p = wrapXZ(aA.xyz);
		float a = aA.w * 6.2832 + uTime * aB.x;
		len = aB.y; minPx = 0.0;
		if (k > 11.5) { dir = vec3(0.0, 1.0, 0.0); w0 = 2.0; w1 = 12.0; col = uCrown * 0.4; }
		else {
dir = normalize(vec3(sin(a) * 0.6, 1.0, cos(a * 0.73 + aA.w * 9.0) * 0.6));
w0 = 1.5; w1 = len * 0.07;
// The searchlights fade with the windows: by day the fog they take their color from is bright.
col = k > 10.5 ? uCrown * 0.32 : (uFogCol * 2.4 + vec3(0.3)) * 0.2 * uLit;
		}
	} else {
		float s = mod(aB.x + uTime * aB.y * aA.w, uL);
		p = aA.x < 0.5 ? vec3(aA.y + aA.z, aB.w, s) : vec3(s, aB.w, aA.y + aA.z);
		p = wrapXZ(p);
		dir = (aA.x < 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)) * -aA.w;
		if (k > 2.5) { dir = -dir; p += dir * 2.6; len = 30.0; w0 = 0.5; w1 = 3.6; minPx = 0.0; col = uHead * 0.14; }
		else { len = aB.y * 0.75; w0 = 0.55; w1 = 0.12; minPx = 1.1; col = (k < 0.5 ? uSign0 : k < 1.5 ? uSign1 : uSign2) * 1.2; }
	}
	vec3 P = p + dir * len * aQ.x;
	float d = length(P - uCam);
	float w = max(mix(w0, w1, aQ.x), d * minPx / uPx);
	P += normalize(cross(dir, P - uCam)) * w * aQ.y;
	vC = col * (1.0 - fogA(P));
	if (k > 9.5) vC *= 0.25 + 1.1 * exp(-max(P.y, 0.0) / 260.0);
	vQ = aQ; vK = k;
	gl_Position = uViewProj * vec4(P, 1.0);
}`;

export const RIBBON_FS = `#version 300 es
precision highp float;
in vec3 vC; in vec2 vQ; in float vK;
layout(location=0) out vec4 o;
layout(location=1) out vec4 o1;
void main() {
	float a = 1.0 - abs(vQ.y);
	float beam = step(2.5, vK);
	float f = mix(pow(1.0 - vQ.x, 2.0), pow(1.0 - vQ.x, 1.4) * smoothstep(0.0, 0.02, vQ.x), beam);
	a = mix(a, a * a, beam);
	o = vec4(vC * a * f, 0.0);
	o1 = vec4(0.0, (1.0 - beam) * a * f * dot(vC, vec3(0.33)) * 0.8, 0.0, 0.0);
}`;

export const PUFF_VS =
	HEAD +
	`
layout(location=0) in vec2 aQ;
layout(location=1) in vec4 aA;
layout(location=2) in vec4 aB;
uniform vec3 uRight, uUp;
out vec2 vQ; out float vA; out vec3 vP; out float vS;
void main() {
	float life = fract(uTime * aB.y + aA.w);
	vec3 p = wrapXZ(aA.xyz);
	float s = aB.x * (0.4 + 1.9 * life);
	p.y += life * aB.x * 3.6;
	p.xz += vec2(0.8, 0.35) * life * life * aB.x * 2.2 + vec2(sin(aB.z * 40.0 + life * 3.0), cos(aB.z * 23.0 + life * 2.0)) * aB.x * 0.25;
	vP = p;
	vA = smoothstep(0.0, 0.12, life) * (1.0 - life) * (1.0 - life) * (aB.w > 0.5 && aB.w < 1.5 ? 1.25 : 0.8);
	p += (uRight * aQ.x + uUp * aQ.y) * s;
	vQ = aQ; vS = aB.z + aA.w;
	gl_Position = uViewProj * vec4(p, 1.0);
}`;

export const PUFF_FS =
	HEAD +
	FRAG +
	`
in vec2 vQ; in float vA; in vec3 vP; in float vS;
uniform vec3 uLamp;
layout(location=0) out vec4 o;
layout(location=1) out vec4 o1;
void main() {
	float a = (1.0 - smoothstep(0.2, 1.0, length(vQ))) * vA * 0.75;
	a *= 0.75 + 0.25 * sin(vQ.x * 5.0 + vS * 30.0) * sin(vQ.y * 4.0 + vS * 17.0);
	vec3 c = uFogCol * 1.5 + glowAt(vP.xz) * (0.7 + 2.2 * exp(-max(vP.y, 0.0) / 40.0)) + uLamp * 0.05;
	c = fogMix(c, vP);
	a *= 1.0 - fogA(vP) * 0.85;
	o = vec4(c * a, a);
	o1 = vec4(0.0);
}`;

export const PRE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uTexel;
out vec4 o;
vec4 tap(vec2 d) {
	vec3 c = texture(uSrc, vUv + uTexel * d).rgb;
	return vec4(c, 1.0) / (1.0 + max(c.r, max(c.g, c.b)));
}
void main() {
	vec4 s = tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0));
	vec3 c = s.rgb / s.a;
	float l = max(c.r, max(c.g, c.b));
	o = vec4(min(c, vec3(6.0)) * smoothstep(0.35, 1.0, l), 1.0);
}`;

export const DOWN_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uTexel;
out vec4 o;
void main() {
	vec3 c = texture(uSrc, vUv).rgb * 4.0 + texture(uSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture(uSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb
		+ texture(uSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture(uSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
	o = vec4(c / 8.0, 1.0);
}`;

export const UP_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uK;
out vec4 o;
void main() {
	vec3 c = texture(uSrc, vUv).rgb * 4.0;
	c += (texture(uSrc, vUv + uTexel * vec2(1.0, 0.0)).rgb + texture(uSrc, vUv - uTexel * vec2(1.0, 0.0)).rgb
		+ texture(uSrc, vUv + uTexel * vec2(0.0, 1.0)).rgb + texture(uSrc, vUv - uTexel * vec2(0.0, 1.0)).rgb) * 2.0;
	c += texture(uSrc, vUv + uTexel).rgb + texture(uSrc, vUv - uTexel).rgb
		+ texture(uSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb + texture(uSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
	o = vec4(c / 16.0 * uK, 1.0);
}`;

/**
 * To the screen: the scene plus its bloom (a tight level for the lights, a wide one that
 * weighs more where the air is thick), a light rain in screen space, then the color grade
 * (a filmic shoulder, contrast, shadows and highlights tinted apart), a faint vignette and a
 * one-bit noise against banding in the dark sky. `uExpo` falls to zero on a cut.
 */
export const SCREEN_FS = `#version 300 es
precision highp float;
uniform sampler2D uScene, uBloomT, uBloomW;
uniform vec2 uRes;
uniform float uExpo, uFog, uFar, uBloom, uClock, uRain;
uniform vec3 uFogCol, uShadow, uHigh;
out vec4 o;
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float h21(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}
vec3 tone(vec3 c) {
	c = 1.0 - exp(-c * uExpo);
	c = mix(c, c * c * (3.0 - 2.0 * c), 0.45);
	c *= mix(uShadow, uHigh, smoothstep(0.02, 0.55, lum(c)));
	return max(mix(vec3(lum(c)), c, 1.1), 0.0);
}
vec3 halo(vec2 uv, float a) {
	float fg = 1.0 - exp(-pow(a * uFar * uFog * 0.0022, 1.3));
	return (texture(uBloomT, uv).rgb * 0.16 + texture(uBloomW, uv).rgb * (0.05 + 0.2 * fg)) * uBloom;
}
float rain(vec2 p) {
	vec2 g = vec2(p.x + p.y * 0.07, p.y) / uRes.y;
	float n = 0.0;
	for (int i = 0; i < 3; i++) {
		float sc = 1.0 + float(i) * 0.6;
		float cols = 70.0 * sc;
		float cx = floor(g.x * cols), fx = fract(g.x * cols);
		float y = g.y * 5.0 * sc + uClock * (9.0 + 3.0 * h21(vec2(cx, float(i) + 2.0))) * sc;
		float cy = floor(y), fy = fract(y);
		float hh = h21(vec2(cx * 1.7 + float(i) * 31.0, cy));
		float xp = 0.2 + 0.6 * h21(vec2(cx, cy + 9.0));
		float line = 1.0 - smoothstep(0.0, 1.5 - 0.3 * float(i), abs(fx - xp) * uRes.y / cols);
		n += line * smoothstep(0.0, 0.08, fy) * (1.0 - smoothstep(0.2, 0.42, fy)) * step(1.0 - uRain * 0.75, hh) * (1.0 - 0.25 * float(i));
	}
	return n;
}
void main() {
	vec2 fc = gl_FragCoord.xy;
	vec2 uv = fc / uRes;
	vec4 s = texture(uScene, uv);
	vec3 c = s.rgb + halo(uv, s.a);
	if (uRain > 0.0) c += rain(fc) * (uFogCol * 0.35 + texture(uBloomW, uv).rgb * 0.5 + 0.012);
	vec2 cc = uv - 0.5;
	c = tone(c) * (1.0 - dot(cc, cc) * 0.5);
	o = vec4(c + (h21(fc) - 0.5) / 255.0, 1.0);
}`;
