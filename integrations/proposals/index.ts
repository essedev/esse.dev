/**
 * The review mode (DECISIONS #50), as an Astro integration. It does nothing unless the dev
 * server runs in a review worktree started by `pnpm review start`, which writes
 * `.review.json` there. In the view worktree it adds the overlay to every page and the
 * `/__proposals` endpoint, which composes the chosen proposals and checks the result out;
 * the base worktree serves the original to compare with.
 */
import type { AstroIntegration } from 'astro';
import { existsSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import {
	checkout,
	worktreeDir,
	compose,
	listProposals,
	readState,
	repoRoot,
	writeState,
	type Choices,
	type ReviewState
} from './git.ts';

// Vite is not a direct dependency: its dev server's type comes from Astro's hook.
type ViteDevServer = Parameters<
	NonNullable<AstroIntegration['hooks']['astro:server:setup']>
>[0]['server'];

/** What `pnpm review start` writes in a review worktree. */
export interface ReviewConfig {
	review: string;
	role: 'view' | 'base';
	/** The base worktree's dev server, for the view to compare with. */
	baseUrl: string;
}

const readConfig = (): ReviewConfig | null => {
	const path = join(process.cwd(), '.review.json');
	return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as ReviewConfig) : null;
};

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

/** Resolves once the watcher has been quiet for a while: Astro has taken the new files in. */
function settled(server: ViteDevServer, quiet = 300, max = 5000) {
	return new Promise<void>((done) => {
		let timer = setTimeout(finish, quiet);
		const limit = setTimeout(finish, max);
		const bump = () => {
			clearTimeout(timer);
			timer = setTimeout(finish, quiet);
		};
		server.watcher.on('all', bump);
		function finish() {
			clearTimeout(timer);
			clearTimeout(limit);
			server.watcher.off('all', bump);
			done();
		}
	});
}

/** The view's state for the overlay: proposals, choices, what made it in and what did not. */
function snapshot(root: string, config: ReviewConfig, extra: object = {}) {
	const state = readState(root, config.review);
	return {
		review: config.review,
		cwd: process.cwd(),
		baseCwd: worktreeDir(root, 'base'),
		proposals: listProposals(root, config.review),
		...state,
		...extra
	};
}

function endpoint(server: ViteDevServer, config: ReviewConfig) {
	const root = repoRoot(process.cwd());
	// One composition at a time: each checks out over the previous one.
	let queue: Promise<unknown> = Promise.resolve();

	const apply = (choices: Choices) => {
		const run = queue.then(async () => {
			const view = compose(root, config.review, choices);
			const wait = settled(server);
			checkout(process.cwd(), view.commit);
			await wait;
			return view;
		});
		queue = run.catch(() => undefined);
		return run;
	};

	return async (req: IncomingMessage, res: ServerResponse) => {
		const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
		if (url.pathname === '/state' && req.method === 'GET') {
			const state = readState(root, config.review);
			const view = compose(root, config.review, state.choices);
			return send(res, 200, JSON.stringify(snapshot(root, config, view)));
		}
		if (url.pathname === '/state' && req.method === 'POST') {
			const next = (await readBody(req)) as Partial<ReviewState>;
			const state = { ...readState(root, config.review), ...next };
			writeState(root, config.review, state);
			const view = await apply(state.choices);
			return send(res, 200, JSON.stringify(snapshot(root, config, view)));
		}
		if (url.pathname === '/base' && req.method === 'GET') {
			const path = url.searchParams.get('path');
			if (!path?.startsWith('/')) return send(res, 400, '{"error":"path"}');
			const response = await fetch(new URL(path, config.baseUrl), {
				headers: { accept: 'text/html' }
			});
			return send(res, response.status, await response.text(), 'text/html');
		}
		send(res, 404, '{"error":"not found"}');
	};
}

/** The review mode: the overlay in a review's view worktree, nothing anywhere else. */
export default function reviewIntegration(): AstroIntegration {
	const config = readConfig();
	return {
		name: 'proposals',
		hooks: {
			'astro:config:setup': ({ command, injectScript }) => {
				if (command !== 'dev' || config?.role !== 'view') return;
				injectScript('page', `import '/integrations/proposals/overlay.ts';`);
			},
			'astro:server:setup': ({ server, logger }) => {
				if (config?.role !== 'view') return;
				const handle = endpoint(server, config);
				// On start the worktree shows the saved choices, whatever was checked out before.
				const root = repoRoot(process.cwd());
				const view = compose(root, config.review, readState(root, config.review).choices);
				checkout(process.cwd(), view.commit);
				server.middlewares.use('/__proposals', (req, res) => {
					handle(req, res).catch((error: Error) => {
						logger.error(`/__proposals${req.url}: ${error.stack ?? error.message}`);
						send(res, 500, JSON.stringify({ error: error.message }));
					});
				});
			}
		}
	};
}
