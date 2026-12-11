/**
 * What the screens show. Today the shader draws its own programs and nothing comes from here.
 * This is the seam for real content on screens and blimp (flag `content`): `screenSource`
 * hands the renderer an image (a canvas with projects and changelog drawn on it), which it
 * uploads to the `uContent` texture whenever `version` changes, and SCREEN_CONTENT decides
 * where a screen shows it instead of its program.
 */

/** The image for `uContent`, or null while there is none. Bump `version` to upload it again. */
export interface ScreenSource {
	image: TexImageSource | null;
	version: number;
}

export const screenSource: ScreenSource = { image: null, version: 0 };

/**
 * GLSL, called by every screen on the color of its own program. `uv` runs 0 to 1 on the
 * screen, `seed` tells one screen from another.
 */
export const SCREEN_CONTENT = `
uniform sampler2D uContent;
vec3 screenContent(vec3 program, vec2 uv, float seed) {
	return program;
}
`;
