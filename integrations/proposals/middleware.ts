/**
 * The review mode's middleware, in `pnpm dev` only: it writes into each page the proposals its
 * render asked, so the overlay marks only those (DECISIONS #50).
 */
import { defineMiddleware } from 'astro:middleware';
import { resetUsed, usedProposals } from '../../src/lib/proposals';

/** Appends `<script id="proposals-used">` with the asked ids to every HTML page. */
export const onRequest = defineMiddleware(async (_context, next) => {
	resetUsed();
	const response = await next();
	if (!response.headers.get('content-type')?.includes('text/html')) return response;
	// Reading the whole body completes the render, so the record is full after it.
	const html = await response.text();
	const tag = `<script type="application/json" id="proposals-used">${JSON.stringify(usedProposals())}</script>`;
	const headers = new Headers(response.headers);
	headers.delete('content-length');
	return new Response(html.replace('</body>', `${tag}</body>`), {
		status: response.status,
		statusText: response.statusText,
		headers
	});
});
