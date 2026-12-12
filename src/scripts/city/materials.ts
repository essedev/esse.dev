/**
 * The surfaces: GLSL the facade and ground shaders call on the color they computed, before
 * the fog. Today both return it as it is. This is the seam for the materials (flags `glass`,
 * `grime`, `wetAsphalt`, `ledPixels`): each one a branch on `flag(F_...)` in here.
 *
 * Both chunks are pasted after the shader's own helpers, so they can use what shaders.ts
 * declares before them: `uCam`, `uTime`, `uFogCol`, `h13`, `glowAt`, `flag`, and in the facade
 * shader `envCol(reflected, position)` and the palette uniforms.
 */

/**
 * Facades, and everything else made of cubes and cylinders. `c` the color, `p` the world
 * position, `n` the normal, `kind` what the solid is (see world.ts), `emit` 1 where it is a
 * light, `dist` the metres from the camera.
 */
export const FACADE_MATERIAL = `
vec3 facadeMaterial(vec3 c, vec3 p, vec3 n, float kind, float emit, float dist) {
	return c;
}
`;

/** The ground. `road` is 1 on asphalt and 0 on a block, `rain` the rain from 0 to 1. */
export const GROUND_MATERIAL = `
vec3 groundMaterial(vec3 c, vec3 p, float road, float rain, float dist) {
	return c;
}
`;

/**
 * The LED screens of billboards, facades and blimps. `c` is the lit color of the pixel, `uv`
 * the position on the screen from 0 to 1, `cell` the LED it falls in.
 */
export const SCREEN_MATERIAL = `
vec3 screenMaterial(vec3 c, vec2 uv, vec2 cell, float dist) {
	return c;
}
`;
