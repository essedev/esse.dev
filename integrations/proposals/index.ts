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
	assertClean,
	changesTo,
	moveHead,
	worktreeDir,
	writeChanges,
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

const CONTENT_SCHEMA = 'src/content.config.ts';

/** The part of a runnable environment's module runner used here (Vite's public API). */
interface Runner {
	evaluatedModules: {
		getModulesByFile(file: string): Set<object> | undefined;
		invalidateModule(module: object): void;
	};
}

/**
 * Drops the modules of written files from every environment and its runner, in the same tick
 * as the write, as Astro does for content data. The content layer reloads the content schema
 * as soon as its watcher event arrives, and Vite's own invalidation can come after it: the
 * schema would then be the old one.
 */
function invalidate(server: ViteDevServer, files: string[]) {
	const timestamp = Date.now();
	for (const environment of Object.values(server.environments)) {
		const runner = (environment as { runner?: Runner }).runner;
		for (const file of files) {
			for (const module of environment.moduleGraph.getModulesByFile(file) ?? [])
				environment.moduleGraph.invalidateModule(module, undefined, timestamp, true);
			for (const module of runner?.evaluatedModules.getModulesByFile(file) ?? [])
				runner?.evaluatedModules.invalidateModule(module);
		}
	}
}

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
			const cwd = process.cwd();
			assertClean(cwd);
			const changes = changesTo(cwd, view.commit);
			// The content schema goes in last, once the content it allows is written: its change
			// resyncs the whole store, which then reads both new. The other way round the content
			// is reloaded against a schema that does not fit it yet and drops out of the store.
			const schema = changes.filter((change) => change.path === CONTENT_SCHEMA);
			const rest = changes.filter((change) => change.path !== CONTENT_SCHEMA);
			for (const batch of [rest, schema]) {
				if (!batch.length) continue;
				const wait = settled(server);
				writeChanges(cwd, batch);
				invalidate(
					server,
					batch.map((change) => join(cwd, change.path))
				);
				await wait;
			}
			moveHead(cwd, view.commit);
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
			'astro:config:setup': ({ command, injectScript, updateConfig }) => {
				if (command !== 'dev' || !config) return;
				// The boot screen names the commit read when the server started, which a swap of
				// the view's files leaves behind: view and base would differ there by chance.
				updateConfig({ vite: { define: { 'import.meta.env.BUILD_COMMIT': '"review"' } } });
				if (config.role !== 'view') return;
				injectScript('page', `import '/integrations/proposals/overlay.ts';`);
			},
			'astro:server:setup': ({ server, logger }) => {
				if (config?.role !== 'view') return;
				const handle = endpoint(server, config);
				// On start the worktree shows the saved choices, whatever was checked out before.
				const root = repoRoot(process.cwd());
				const view = compose(root, config.review, readState(root, config.review).choices);
				const cwd = process.cwd();
				const changes = changesTo(cwd, view.commit);
				if (changes.length) {
					// A restart (a proposal that changes the Astro config) must not fail on files
					// edited by hand: the view stays where it is and says so.
					try {
						assertClean(cwd);
						writeChanges(cwd, changes);
						moveHead(cwd, view.commit);
					} catch (error) {
						logger.warn((error as Error).message);
					}
				}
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
