/**
 * The review mode of the proposals (DECISIONS #50), as an Astro integration. In `pnpm dev` it
 * adds the overlay to every page, a middleware that tells the overlay which proposals the page
 * asked, and the `/__proposals` endpoint that saves the choices and renders a page with one
 * proposal forced on or off. A build only warns about the proposals still open.
 */
import type { AstroIntegration } from 'astro';
import { readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { STATE_FILE, type ProposalState } from '../../src/lib/proposals';
import { proposals } from '../../src/proposals';

const readState = (): ProposalState => {
	try {
		return JSON.parse(readFileSync(STATE_FILE, 'utf8')) as ProposalState;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { choices: {} };
		throw error;
	}
};

const writeState = (state: ProposalState) =>
	writeFileSync(STATE_FILE, `${JSON.stringify(state, null, '\t')}\n`);

const readBody = async (req: IncomingMessage) => {
	let body = '';
	for await (const chunk of req) body += chunk;
	return JSON.parse(body) as unknown;
};

const send = (res: ServerResponse, status: number, body: string, type = 'application/json') => {
	res.statusCode = status;
	res.setHeader('Content-Type', type);
	res.end(body);
};

// One render at a time: the override lives in the shared state file for its length.
let rendering: Promise<unknown> = Promise.resolve();

/**
 * The page at `path`, rendered by this dev server with one proposal forced to a variant, or
 * off with an empty one. The overlay compares it with the page as it is.
 */
async function renderWith(origin: string, path: string, id: string, variant: string | null) {
	const run = rendering.then(async () => {
		const saved = readState();
		writeState({ ...saved, override: { [id]: variant } });
		try {
			const response = await fetch(new URL(path, origin), { headers: { accept: 'text/html' } });
			return await response.text();
		} finally {
			writeState(saved);
		}
	});
	rendering = run.catch(() => undefined);
	return run;
}

async function handle(req: IncomingMessage, res: ServerResponse) {
	const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
	if (url.pathname === '/state' && req.method === 'GET')
		return send(res, 200, JSON.stringify(readState()));
	if (url.pathname === '/state' && req.method === 'POST') {
		const next = (await readBody(req)) as Partial<ProposalState>;
		const state = { ...readState(), ...next };
		delete state.override;
		writeState(state);
		return send(res, 200, JSON.stringify(state));
	}
	if (url.pathname === '/render' && req.method === 'GET') {
		const path = url.searchParams.get('path');
		const id = url.searchParams.get('id');
		if (!path?.startsWith('/') || !id) return send(res, 400, '{"error":"path and id"}');
		const html = await renderWith(
			`http://${req.headers.host}`,
			path,
			id,
			url.searchParams.get('variant') || null
		);
		return send(res, 200, html, 'text/html');
	}
	send(res, 404, '{"error":"not found"}');
}

/** The proposals' review mode: the overlay in `pnpm dev`, a warning in a build. */
export default function proposalsIntegration(): AstroIntegration {
	return {
		name: 'proposals',
		hooks: {
			'astro:config:setup': ({ command, addMiddleware, injectScript }) => {
				if (command !== 'dev') return;
				addMiddleware({
					entrypoint: new URL('./middleware.ts', import.meta.url),
					order: 'pre'
				});
				injectScript('page', `import '/integrations/proposals/overlay.ts';`);
			},
			'astro:server:setup': ({ server, logger }) => {
				server.middlewares.use('/__proposals', (req, res) => {
					handle(req, res).catch((error: Error) => {
						logger.error(`/__proposals${req.url}: ${error.stack ?? error.message}`);
						send(res, 500, JSON.stringify({ error: error.message }));
					});
				});
			},
			'astro:build:done': ({ logger }) => {
				if (proposals.length)
					logger.warn(
						`${proposals.length} proposals under review (${proposals.map((p) => p.id).join(', ')}): the build shows the originals.`
					);
			}
		}
	};
}
