/**
 * Draws the city with WebGL2, by hand. One frame is: the solids' depth alone, then their color
 * where the depth matches (so the facade shader runs once per pixel), the blimps, the ground,
 * the sky where nothing else was drawn, the steam, the additive lights; a bloom of five levels
 * from half to a thirty-second of the size; the grade to the screen.
 */
import { FOV, type Frame, type Vec3 } from './camera';
import type { Look } from './environment';
import { flagBits } from './flags';
import { screenSource } from './screens';
import * as glsl from './shaders';
import { FAR, L, LM, N, P, R, type World } from './world';

type Mat4 = number[];
type Program = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };

/** Bloom levels: from half to a thirty-second of the size. */
const BLOOM_LEVELS = 5;

// Matrices, column by column as WebGL wants them.
function perspective(fovy: number, aspect: number, near: number, far: number): Mat4 {
	const f = 1 / Math.tan(fovy / 2);
	const nf = 1 / (near - far);
	return [
		f / aspect,
		0,
		0,
		0,
		0,
		f,
		0,
		0,
		0,
		0,
		(far + near) * nf,
		-1,
		0,
		0,
		2 * far * near * nf,
		0
	];
}
function lookAt(e: Vec3, t: Vec3): Mat4 {
	let zx = e[0] - t[0];
	let zy = e[1] - t[1];
	let zz = e[2] - t[2];
	let l = Math.hypot(zx, zy, zz);
	zx /= l;
	zy /= l;
	zz /= l;
	// The right vector, from an up that is always +y: no shot looks straight down.
	let xx = zz;
	let xz = -zx;
	l = Math.hypot(xx, xz);
	xx /= l;
	xz /= l;
	const yx = zy * xz;
	const yy = zz * xx - zx * xz;
	const yz = -zy * xx;
	return [
		xx,
		yx,
		zx,
		0,
		0,
		yy,
		zy,
		0,
		xz,
		yz,
		zz,
		0,
		-(xx * e[0] + xz * e[2]),
		-(yx * e[0] + yy * e[1] + yz * e[2]),
		-(zx * e[0] + zy * e[1] + zz * e[2]),
		1
	];
}
function mul(a: Mat4, b: Mat4): Mat4 {
	const o = new Array<number>(16);
	for (let c = 0; c < 4; c++)
		for (let r = 0; r < 4; r++) {
			let s = 0;
			for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
			o[c * 4 + r] = s;
		}
	return o;
}
function invert(m: Mat4): Mat4 {
	const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
	const b00 = a00 * a11 - a01 * a10;
	const b01 = a00 * a12 - a02 * a10;
	const b02 = a00 * a13 - a03 * a10;
	const b03 = a01 * a12 - a02 * a11;
	const b04 = a01 * a13 - a03 * a11;
	const b05 = a02 * a13 - a03 * a12;
	const b06 = a20 * a31 - a21 * a30;
	const b07 = a20 * a32 - a22 * a30;
	const b08 = a20 * a33 - a23 * a30;
	const b09 = a21 * a32 - a22 * a31;
	const b10 = a21 * a33 - a23 * a31;
	const b11 = a22 * a33 - a23 * a32;
	const det = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
	return [
		(a11 * b11 - a12 * b10 + a13 * b09) * det,
		(a02 * b10 - a01 * b11 - a03 * b09) * det,
		(a31 * b05 - a32 * b04 + a33 * b03) * det,
		(a22 * b04 - a21 * b05 - a23 * b03) * det,
		(a12 * b08 - a10 * b11 - a13 * b07) * det,
		(a00 * b11 - a02 * b08 + a03 * b07) * det,
		(a32 * b02 - a30 * b05 - a33 * b01) * det,
		(a20 * b05 - a22 * b02 + a23 * b01) * det,
		(a10 * b10 - a11 * b08 + a13 * b06) * det,
		(a01 * b08 - a00 * b10 - a03 * b06) * det,
		(a30 * b04 - a31 * b02 + a33 * b00) * det,
		(a21 * b02 - a20 * b04 - a23 * b00) * det,
		(a11 * b07 - a10 * b09 - a12 * b06) * det,
		(a00 * b09 - a01 * b07 + a02 * b06) * det,
		(a31 * b01 - a30 * b03 - a32 * b00) * det,
		(a20 * b03 - a21 * b01 + a22 * b00) * det
	];
}

// A triangle with a normal per vertex, wound so that it faces out.
function tri(
	out: number[],
	a: number[],
	b: number[],
	c: number[],
	na: number[],
	nb: number[],
	nc: number[],
	extra: number[] = []
) {
	const ux = b[0] - a[0];
	const uy = b[1] - a[1];
	const uz = b[2] - a[2];
	const vx = c[0] - a[0];
	const vy = c[1] - a[1];
	const vz = c[2] - a[2];
	const fx = uy * vz - uz * vy;
	const fy = uz * vx - ux * vz;
	const fz = ux * vy - uy * vx;
	const front =
		fx * (na[0] + nb[0] + nc[0]) + fy * (na[1] + nb[1] + nc[1]) + fz * (na[2] + nb[2] + nc[2]) >= 0;
	if (front) out.push(...a, ...na, ...extra, ...b, ...nb, ...extra, ...c, ...nc, ...extra);
	else out.push(...a, ...na, ...extra, ...c, ...nc, ...extra, ...b, ...nb, ...extra);
}
function quad(out: number[], q: number[][], n: number[], extra?: number[]) {
	tri(out, q[0], q[1], q[2], n, n, n, extra);
	tri(out, q[0], q[2], q[3], n, n, n, extra);
}
function boxMesh(out: number[], c: number[], sz: number[], extra?: number[]) {
	const [x0, y0, z0] = [c[0] - sz[0] / 2, c[1] - sz[1] / 2, c[2] - sz[2] / 2];
	const [x1, y1, z1] = [c[0] + sz[0] / 2, c[1] + sz[1] / 2, c[2] + sz[2] / 2];
	const face = (q: number[][], n: number[]) => quad(out, q, n, extra);
	face(
		[
			[x1, y0, z0],
			[x1, y1, z0],
			[x1, y1, z1],
			[x1, y0, z1]
		],
		[1, 0, 0]
	);
	face(
		[
			[x0, y0, z0],
			[x0, y1, z0],
			[x0, y1, z1],
			[x0, y0, z1]
		],
		[-1, 0, 0]
	);
	face(
		[
			[x0, y0, z1],
			[x1, y0, z1],
			[x1, y1, z1],
			[x0, y1, z1]
		],
		[0, 0, 1]
	);
	face(
		[
			[x0, y0, z0],
			[x1, y0, z0],
			[x1, y1, z0],
			[x0, y1, z0]
		],
		[0, 0, -1]
	);
	face(
		[
			[x0, y1, z0],
			[x1, y1, z0],
			[x1, y1, z1],
			[x0, y1, z1]
		],
		[0, 1, 0]
	);
	face(
		[
			[x0, y0, z0],
			[x1, y0, z0],
			[x1, y0, z1],
			[x0, y0, z1]
		],
		[0, -1, 0]
	);
}

/** A renderer bound to a canvas. */
export interface Renderer {
	/** Sizes the buffers to the canvas, in device pixels. */
	resize(width: number, height: number): void;
	/** Draws a frame: `t` moves the scene, `clock` the rain, `look` is how it is lit. */
	draw(frame: Frame, t: number, clock: number, look: Look): void;
	/** Width over height of the buffers. */
	aspect(): number;
	/** Frees the context. */
	dispose(): void;
}

/**
 * The renderer, or null where it cannot run: no WebGL2, no float render targets, or a shader
 * that does not compile on this GPU. The caller then keeps the wallpaper.
 */
export function createRenderer(canvas: HTMLCanvasElement, world: World): Renderer | null {
	const context = canvas.getContext('webgl2', {
		antialias: false,
		alpha: false,
		failIfMajorPerformanceCaveat: true
	});
	// The scene keeps lights above 1 for the bloom: without float targets it has no highlights.
	if (!context || !context.getExtension('EXT_color_buffer_float')) return null;
	// A software renderer draws it on the CPU, a frame a second, and stalls the page. Chromium
	// does not count its own as a performance caveat, so it is recognized by name.
	const info = context.getExtension('WEBGL_debug_renderer_info');
	const name = info ? String(context.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
	if (/swiftshader|llvmpipe|software/i.test(name)) return null;
	const gl = context;

	function shader(type: number, src: string) {
		const s = gl.createShader(type)!;
		gl.shaderSource(s, src);
		gl.compileShader(s);
		return s;
	}
	function program(vs: string, fs: string): Program {
		const p = gl.createProgram()!;
		gl.attachShader(p, shader(gl.VERTEX_SHADER, vs));
		gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
		gl.linkProgram(p);
		if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('city: shader');
		const u: Program['u'] = {};
		const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
		for (let i = 0; i < n; i++) {
			const info = gl.getActiveUniform(p, i);
			if (info) u[info.name] = gl.getUniformLocation(p, info.name);
		}
		return { p, u };
	}
	function attribs(data: number[] | Float32Array, stride: number, list: number[][], divisor = 0) {
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(
			gl.ARRAY_BUFFER,
			data instanceof Float32Array ? data : new Float32Array(data),
			gl.STATIC_DRAW
		);
		for (const [loc, size, off] of list) {
			gl.enableVertexAttribArray(loc);
			gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off);
			gl.vertexAttribDivisor(loc, divisor);
		}
	}
	function texture(w: number, h: number, data: Uint8Array | null, filter: number, float = false) {
		const t = gl.createTexture()!;
		gl.bindTexture(gl.TEXTURE_2D, t);
		if (float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
		else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
		return t;
	}
	const clamped = (t: WebGLTexture) => {
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		return t;
	};

	let progs: Record<
		| 'depth'
		| 'build'
		| 'ground'
		| 'sky'
		| 'blimp'
		| 'point'
		| 'ribbon'
		| 'puff'
		| 'pre'
		| 'down'
		| 'up'
		| 'screen',
		Program
	>;
	try {
		progs = {
			depth: program(glsl.BUILD_VS, glsl.DEPTH_FS),
			build: program(glsl.BUILD_VS, glsl.BUILD_FS),
			ground: program(glsl.GROUND_VS, glsl.GROUND_FS),
			sky: program(glsl.SKY_VS, glsl.SKY_FS),
			blimp: program(glsl.BLIMP_VS, glsl.BLIMP_FS),
			point: program(glsl.POINT_VS, glsl.POINT_FS),
			ribbon: program(glsl.RIBBON_VS, glsl.RIBBON_FS),
			puff: program(glsl.PUFF_VS, glsl.PUFF_FS),
			pre: program(glsl.SKY_VS, glsl.PRE_FS),
			down: program(glsl.SKY_VS, glsl.DOWN_FS),
			up: program(glsl.SKY_VS, glsl.UP_FS),
			screen: program(glsl.SKY_VS, glsl.SCREEN_FS)
		};
	} catch {
		gl.getExtension('WEBGL_lose_context')?.loseContext();
		return null;
	}

	// Position, size, seed and the rest of an instance: 14 floats.
	const INSTANCE = [
		[2, 3, 0],
		[3, 3, 12],
		[4, 4, 24],
		[5, 4, 40]
	];
	const MESH = [
		[0, 3, 0],
		[1, 3, 12]
	];
	const SQUARE = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
	const vao = () => {
		const v = gl.createVertexArray()!;
		gl.bindVertexArray(v);
		return v;
	};

	// Cube: y from 0 to 1, x and z from -0.5 to 0.5. It has a bottom: bridges, wagons and cars
	// are seen from below.
	const cube: number[] = [];
	boxMesh(cube, [0, 0.5, 0], [1, 1, 1]);
	const vaoBoxes = vao();
	attribs(cube, 24, MESH);
	attribs(world.boxes, 56, INSTANCE, 1);

	// Cylinder with 20 sides and its roof, for round towers, chimneys, tanks and rings.
	const cyl: number[] = [];
	for (let k = 0; k < 20; k++) {
		const a0 = (k / 20) * 2 * Math.PI;
		const a1 = ((k + 1) / 20) * 2 * Math.PI;
		const n0 = [Math.cos(a0), 0, Math.sin(a0)];
		const n1 = [Math.cos(a1), 0, Math.sin(a1)];
		const p = (n: number[], y: number) => [n[0] * 0.5, y, n[2] * 0.5];
		tri(cyl, p(n0, 0), p(n1, 0), p(n1, 1), n0, n1, n1);
		tri(cyl, p(n0, 0), p(n1, 1), p(n0, 1), n0, n1, n0);
		tri(cyl, [0, 1, 0], p(n0, 1), p(n1, 1), [0, 1, 0], [0, 1, 0], [0, 1, 0]);
	}
	const vaoCyls = vao();
	attribs(cyl, 24, MESH);
	attribs(world.cyls, 56, INSTANCE, 1);

	// Blimp: an ellipsoid hull along z (part 0), four fins (1), the gondola (2).
	const blimp: number[] = [];
	const hull = (i: number, j: number) => {
		const ph = (i / 22) * Math.PI;
		const th = (j / 16) * 2 * Math.PI;
		const r = 10 * Math.sin(ph) * (1 - 0.18 * Math.cos(ph));
		const p = [r * Math.cos(th), r * Math.sin(th), 35 * Math.cos(ph)];
		const n = [p[0] / 100, p[1] / 100, p[2] / 1225];
		const l = Math.hypot(...n) || 1;
		return [p, n.map((v) => v / l)];
	};
	for (let i = 0; i < 22; i++)
		for (let j = 0; j < 16; j++) {
			const [a, na] = hull(i, j);
			const [b, nb] = hull(i + 1, j);
			const [c, nc] = hull(i + 1, j + 1);
			const [d, nd] = hull(i, j + 1);
			tri(blimp, a, b, c, na, nb, nc, [0]);
			tri(blimp, a, c, d, na, nc, nd, [0]);
		}
	for (const [ax, sg] of [
		[0, 1],
		[0, -1],
		[1, 1],
		[1, -1]
	]) {
		const pt = (z: number, r: number) => (ax ? [0, r * sg, z] : [r * sg, 0, z]);
		quad(
			blimp,
			[pt(-20, 6), pt(-35, 3), pt(-36, 13), pt(-27, 13)],
			ax ? [1, 0, 0] : [0, 1, 0],
			[1]
		);
	}
	boxMesh(blimp, [0, -11.2, 3], [3.6, 3, 16], [2]);
	const vaoBlimps = vao();
	attribs(blimp, 28, [...MESH, [2, 1, 24]]);
	attribs(
		world.blimps,
		32,
		[
			[3, 4, 0],
			[4, 4, 16]
		],
		1
	);

	const PAIR = [
		[1, 4, 0],
		[2, 4, 16]
	];
	const vaoGround = vao();
	attribs(SQUARE, 0, [[0, 2, 0]]);
	const vaoPoints = vao();
	attribs(world.points, 32, [
		[0, 4, 0],
		[1, 4, 16]
	]);
	const vaoRibbons = vao();
	attribs([0, -1, 1, -1, 1, 1, 0, -1, 1, 1, 0, 1], 0, [[0, 2, 0]]);
	attribs(world.ribbons, 32, PAIR, 1);
	const vaoPuffs = vao();
	attribs(SQUARE, 0, [[0, 2, 0]]);
	attribs(world.puffs, 32, PAIR, 1);
	// The full-screen passes draw one triangle from gl_VertexID: no attributes.
	const vaoScreen = vao();
	gl.bindVertexArray(null);

	const airTex = texture(world.airSize, world.airSize, world.airBytes, gl.LINEAR);
	const lotsTex = texture(2 * N, 2 * N, world.lotGrid, gl.NEAREST);

	let W = 0;
	let H = 0;
	let sceneTex: WebGLTexture | null = null;
	const sceneFbo = gl.createFramebuffer();
	const depth = gl.createRenderbuffer();
	const bloomTex: WebGLTexture[] = [];
	const bloomFbo: WebGLFramebuffer[] = [];
	const bloomSize: [number, number][] = [];

	// The screens' content: one black pixel until screens.ts has an image.
	const contentTex = texture(1, 1, new Uint8Array([0, 0, 0, 255]), gl.LINEAR);
	let contentVersion = 0;
	let flags = 0;

	function resize(width: number, height: number) {
		if (width === W && height === H) return;
		W = width;
		H = height;
		canvas.width = W;
		canvas.height = H;
		gl.deleteTexture(sceneTex);
		// Linear: the bloom reads the scene between one pixel and the next.
		sceneTex = clamped(texture(W, H, null, gl.LINEAR, true));
		for (let k = 0; k < BLOOM_LEVELS; k++) {
			bloomSize[k] = [Math.max(1, Math.ceil(W / (2 << k))), Math.max(1, Math.ceil(H / (2 << k)))];
			if (bloomTex[k]) gl.deleteTexture(bloomTex[k]);
			bloomTex[k] = clamped(texture(bloomSize[k][0], bloomSize[k][1], null, gl.LINEAR, true));
			bloomFbo[k] ??= gl.createFramebuffer()!;
			gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFbo[k]);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, bloomTex[k], 0);
		}
		gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
		gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H);
		gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
		gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	}

	// Camera, time, fog and the palette colors a program uses.
	function setWorld(u: Program['u'], viewProj: Mat4, eye: Vec3, t: number, look: Look) {
		const PALETTE = look.palette;
		gl.uniform1i(u.uFlags, flags);
		gl.uniform1i(u.uContent, 4);
		gl.uniformMatrix4fv(u.uViewProj, false, viewProj);
		gl.uniform3fv(u.uCam, eye);
		gl.uniform1f(u.uL, L);
		gl.uniform1f(u.uTime, t);
		gl.uniform1f(u.uFog, look.fog);
		gl.uniform1f(u.uLit, look.lit);
		gl.uniform1f(u.uCloud, look.cloud);
		gl.uniform1f(u.uFar, FAR);
		gl.uniform3fv(u.uFogCol, PALETTE.fog);
		gl.uniform1f(u.uAirK, 1);
		// The size of a pixel at one metre: the facades soften their detail with distance.
		gl.uniform1f(u.uPxK, (2 * Math.tan(FOV / 2)) / H);
		gl.uniform1i(u.uAir, 7);
		gl.uniform2f(u.uLM, LM.x, LM.z);
		// The light the districts put in the air: street lamps and the three sign colors.
		[PALETTE.lamp, ...PALETTE.sign].forEach((col, k) =>
			gl.uniform3f(u[`uGlow${k}`], col[0] * 0.6, col[1] * 0.6, col[2] * 0.6)
		);
		const colors: [string, number[]][] = [
			['uWall', PALETTE.wall],
			['uWinA', PALETTE.winA],
			['uWinB', PALETTE.winB],
			['uZenith', PALETTE.zenith],
			['uSign0', PALETTE.sign[0]],
			['uSign1', PALETTE.sign[1]],
			['uSign2', PALETTE.sign[2]],
			['uLamp', PALETTE.lamp],
			['uHead', PALETTE.head],
			['uTail', PALETTE.tail],
			['uBlink', PALETTE.blink],
			['uCrown', PALETTE.crown]
		];
		for (const [name, col] of colors) if (u[name]) gl.uniform3fv(u[name], col);
	}

	function draw(frame: Frame, t: number, clock: number, look: Look) {
		if (!W || !H) return;
		const PALETTE = look.palette;
		flags = flagBits();
		// The image of the screens' content (screens.ts), uploaded when it changes.
		gl.activeTexture(gl.TEXTURE4);
		gl.bindTexture(gl.TEXTURE_2D, contentTex);
		if (screenSource.image && screenSource.version !== contentVersion) {
			contentVersion = screenSource.version;
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, screenSource.image);
			// A far screen reads the content many texels to a pixel: without mipmaps it shimmers.
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
			gl.generateMipmap(gl.TEXTURE_2D);
		}
		const { eye } = frame;
		const view = lookAt(eye, frame.target);
		const viewProj = mul(perspective(FOV, W / H, 1, FAR), view);
		const use = (pr: Program) => {
			gl.useProgram(pr.p);
			setWorld(pr.u, viewProj, eye, t, look);
			return pr.u;
		};

		gl.activeTexture(gl.TEXTURE7);
		gl.bindTexture(gl.TEXTURE_2D, airTex);
		gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
		gl.viewport(0, 0, W, H);
		gl.disable(gl.BLEND);
		gl.enable(gl.DEPTH_TEST);
		gl.depthFunc(gl.LESS);
		gl.depthMask(true);
		gl.clear(gl.DEPTH_BUFFER_BIT);
		gl.enable(gl.CULL_FACE);

		// Everything made of cubes and cylinders. First the depth alone, then the color where
		// the pixel is the one in front.
		const solids = (u: Program['u']) => {
			gl.uniform1f(u.uCyl, 0);
			gl.bindVertexArray(vaoBoxes);
			gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, world.boxes.length / 14);
			gl.uniform1f(u.uCyl, 1);
			gl.bindVertexArray(vaoCyls);
			gl.drawArraysInstanced(gl.TRIANGLES, 0, cyl.length / 6, world.cyls.length / 14);
		};
		gl.colorMask(false, false, false, false);
		solids(use(progs.depth));
		gl.colorMask(true, true, true, true);
		gl.depthFunc(gl.LEQUAL);
		gl.depthMask(false);
		solids(use(progs.build));
		gl.depthFunc(gl.LESS);
		gl.depthMask(true);
		gl.disable(gl.CULL_FACE);

		// The content tells a blimp's screens from the city's (screens.ts).
		gl.uniform1f(use(progs.blimp).uBlimpScreen, 1);
		gl.bindVertexArray(vaoBlimps);
		gl.drawArraysInstanced(gl.TRIANGLES, 0, blimp.length / 7, world.blimps.length / 8);

		// The ground after the buildings, so it is not shaded under them.
		let u = use(progs.ground);
		gl.uniform1f(u.uP, P);
		gl.uniform1f(u.uR, R);
		gl.uniform1f(u.uRain, look.rain);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, lotsTex);
		gl.uniform1i(u.uLots, 0);
		// The bloom of the frame before: the lights the wet ground mirrors (materials.ts).
		gl.activeTexture(gl.TEXTURE5);
		gl.bindTexture(gl.TEXTURE_2D, bloomTex[0]);
		gl.uniform1i(u.uPrev, 5);
		gl.bindVertexArray(vaoGround);
		gl.drawArrays(gl.TRIANGLES, 0, 6);

		// The sky, only where nothing was drawn.
		gl.depthMask(false);
		gl.depthFunc(gl.LEQUAL);
		u = use(progs.sky);
		gl.uniformMatrix4fv(u.uInv, false, invert(viewProj));
		gl.bindVertexArray(vaoScreen);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.depthFunc(gl.LESS);

		// Steam lies over the scene and leaves the distance in alpha alone.
		gl.enable(gl.BLEND);
		gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
		u = use(progs.puff);
		gl.uniform3f(u.uRight, view[0], view[4], view[8]);
		gl.uniform3f(u.uUp, view[1], view[5], view[9]);
		gl.bindVertexArray(vaoPuffs);
		gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, world.puffs.length / 8);

		// Lights, trails and searchlights: additive.
		gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
		const px = H / (2 * Math.tan(FOV / 2));
		u = use(progs.ribbon);
		gl.uniform1f(u.uPx, px);
		gl.bindVertexArray(vaoRibbons);
		gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, world.ribbons.length / 8);
		u = use(progs.point);
		gl.uniform1f(u.uPx, px);
		gl.bindVertexArray(vaoPoints);
		gl.drawArrays(gl.POINTS, 0, world.points.length / 8);
		gl.disable(gl.BLEND);
		gl.disable(gl.DEPTH_TEST);

		// Bloom: down to a thirty-second, then back up adding each level.
		gl.activeTexture(gl.TEXTURE0);
		gl.bindVertexArray(vaoScreen);
		const pass = (pr: Program, k: number, src: WebGLTexture | null, sw: number, sh: number) => {
			gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFbo[k]);
			gl.viewport(0, 0, bloomSize[k][0], bloomSize[k][1]);
			gl.bindTexture(gl.TEXTURE_2D, src);
			gl.uniform2f(pr.u.uTexel, 1 / sw, 1 / sh);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};
		gl.useProgram(progs.pre.p);
		gl.uniform1i(progs.pre.u.uSrc, 0);
		pass(progs.pre, 0, sceneTex, W, H);
		gl.useProgram(progs.down.p);
		gl.uniform1i(progs.down.u.uSrc, 0);
		for (let k = 1; k < BLOOM_LEVELS; k++)
			pass(progs.down, k, bloomTex[k - 1], bloomSize[k - 1][0], bloomSize[k - 1][1]);
		gl.useProgram(progs.up.p);
		gl.uniform1i(progs.up.u.uSrc, 0);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE);
		for (let k = BLOOM_LEVELS - 2; k >= 0; k--) {
			gl.uniform1f(progs.up.u.uK, k === 0 ? 0.8 : 1);
			pass(progs.up, k, bloomTex[k + 1], bloomSize[k + 1][0], bloomSize[k + 1][1]);
		}
		gl.disable(gl.BLEND);

		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, W, H);
		u = progs.screen.u;
		gl.useProgram(progs.screen.p);
		gl.bindTexture(gl.TEXTURE_2D, sceneTex);
		gl.uniform1i(u.uScene, 0);
		gl.activeTexture(gl.TEXTURE5);
		gl.bindTexture(gl.TEXTURE_2D, bloomTex[0]);
		gl.uniform1i(u.uBloomT, 5);
		gl.activeTexture(gl.TEXTURE6);
		gl.bindTexture(gl.TEXTURE_2D, bloomTex[2]);
		gl.uniform1i(u.uBloomW, 6);
		gl.uniform2f(u.uRes, W, H);
		gl.uniform1f(u.uBloom, look.bloom);
		gl.uniform1f(u.uRain, look.rain);
		gl.uniform3fv(u.uShadow, PALETTE.shadow);
		gl.uniform3fv(u.uHigh, PALETTE.high);
		gl.uniform1f(u.uClock, clock % 600);
		gl.uniform1f(u.uFog, look.fog);
		gl.uniform1f(u.uFar, FAR);
		gl.uniform3fv(u.uFogCol, PALETTE.fog);
		gl.uniform1f(u.uExpo, look.exposure * frame.fade);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.bindVertexArray(null);
	}

	return {
		resize,
		draw,
		aspect: () => (H ? W / H : 16 / 9),
		dispose: () => gl.getExtension('WEBGL_lose_context')?.loseContext()
	};
}
