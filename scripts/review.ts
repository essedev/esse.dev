/**
 * `pnpm review`: the review mode's commands (DECISIONS #50). A review is a base commit and a
 * branch per proposal variant; two worktrees next to the repo serve the base and the view,
 * a third is where proposals are written.
 *
 *   pnpm review start <name>       worktrees and dev servers (view from :4770, base next to it)
 *   pnpm review stop               stops the two dev servers
 *   pnpm review list               proposals, what is on, what is out
 *   pnpm review edit p23-a [--on p19-a]  the author worktree on a variant's branch
 *   pnpm review resolve p6-a p60-a the branch that joins variants touching the same lines
 *   pnpm review accept p23 [b]     the variant's commits onto main, its branches deleted
 *   pnpm review drop p23           its branches deleted
 *   pnpm review sync               every branch rebased on main, the base moved there
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import {
	assertClean,
	baseOf,
	compose,
	ensureReview,
	git,
	learnResolution,
	listProposals,
	parseResolutionName,
	rebaseKnown,
	readState,
	rebuildResolution,
	repoRoot,
	setBase,
	worktreeDir,
	writeState
} from '../integrations/proposals/git.ts';

/**
 * The ports the review picks from, the view first and the base on the next: esse.dev's range
 * in Portsage (4770-4779), where nothing else on this machine is registered.
 */
const FIRST_PORT = Number(process.env.REVIEW_PORT ?? 4770);
const LAST_PORT = FIRST_PORT + 9;

const root = repoRoot(process.cwd());
const currentFile = join(
	resolve(root, git(root, ['rev-parse', '--git-common-dir'])),
	'review',
	'current'
);
const [command, ...args] = process.argv.slice(2);

function fail(message: string): never {
	console.error(message);
	process.exit(1);
}

function current(): string {
	if (!existsSync(currentFile)) fail('No review started: pnpm review start <name>');
	return readFileSync(currentFile, 'utf8').trim();
}

const run = (cwd: string, cmd: string, cmdArgs: string[]) => {
	const result = spawnSync(cmd, cmdArgs, { cwd, stdio: 'inherit' });
	if (result.status !== 0) fail(`${cmd} ${cmdArgs.join(' ')} failed in ${cwd}`);
};

/** A worktree of the review on a commit, with its dependencies and the local secrets. */
function ensureWorktree(role: 'view' | 'base' | 'author', commit: string) {
	const dir = worktreeDir(root, role);
	if (!existsSync(dir)) git(root, ['worktree', 'add', '--detach', dir, commit]);
	if (!existsSync(join(dir, 'node_modules')))
		run(dir, 'pnpm', ['install', '--frozen-lockfile', '--prefer-offline']);
	const secrets = join(root, '.dev.vars');
	if (existsSync(secrets) && !existsSync(join(dir, '.dev.vars')))
		symlinkSync(secrets, join(dir, '.dev.vars'));
	return dir;
}

async function waitFor(url: string) {
	for (let i = 0; i < 120; i++) {
		try {
			if ((await fetch(url)).status < 500) return;
		} catch {
			// Not listening yet.
		}
		await new Promise((r) => setTimeout(r, 500));
	}
	fail(`${url} did not answer in a minute: pnpm exec astro dev logs, in its worktree`);
}

const answers = (port: number, host: string) =>
	new Promise<boolean>((done) => {
		const socket = connect({ port, host });
		socket.setTimeout(500);
		socket.once('connect', () => (socket.destroy(), done(true)));
		socket.once('error', () => done(false));
		socket.once('timeout', () => (socket.destroy(), done(false)));
	});

/**
 * Whether something already listens on a local port, on either loopback. Astro listens on
 * `::1` alone, a Docker container on both: a check of `localhost` only sees one of them, and the
 * browser can land on the other.
 */
const listening = async (port: number) =>
	(await answers(port, '127.0.0.1')) || (await answers(port, '::1'));

// Astro moves to the next port by itself when one is taken: the view would then compare with
// whatever answers on the base's port. So the pair is picked here, free, before starting.
async function freePorts() {
	for (let view = FIRST_PORT; view < LAST_PORT; view += 2)
		if (!(await listening(view)) && !(await listening(view + 1))) return { view, base: view + 1 };
	return fail(
		`No two free ports in ${FIRST_PORT}-${LAST_PORT}: pnpm review stop, or set REVIEW_PORT`
	);
}

async function start(name: string) {
	if (!name) fail('pnpm review start <name>');
	const base = ensureReview(root, name);
	mkdirSync(dirname(currentFile), { recursive: true });
	writeFileSync(currentFile, `${name}\n`);
	const baseDir = ensureWorktree('base', base);
	git(baseDir, ['checkout', '--quiet', '--detach', base]);
	const viewDir = ensureWorktree('view', base);
	// The view starts on its composition: the dev server loads this repo's integration once,
	// and one written after it starts would not run.
	assertClean(viewDir);
	git(viewDir, [
		'checkout',
		'--quiet',
		'--detach',
		compose(root, name, readState(root, name).choices).commit
	]);
	// A server left running from an earlier start would keep its port and its old code: Astro
	// answers "already running" and the review would point at the wrong port.
	stop();
	const ports = await freePorts();
	const baseUrl = `http://localhost:${ports.base}`;
	for (const [dir, role] of [
		[baseDir, 'base'],
		[viewDir, 'view']
	] as const) {
		writeFileSync(join(dir, '.review.json'), JSON.stringify({ review: name, role, baseUrl }));
		// Astro backgrounds by itself only when no terminal is attached (an agent's shell): from a
		// terminal it would hold this script on the base and never start the view.
		run(dir, 'pnpm', ['exec', 'astro', 'dev', '--background', '--port', String(ports[role])]);
	}
	await waitFor(`${baseUrl}/`);
	await waitFor(`http://localhost:${ports.view}/`);
	console.log(`Review "${name}": http://localhost:${ports.view} (base on ${baseUrl})`);
}

function stop() {
	for (const role of ['view', 'base'] as const) {
		const dir = worktreeDir(root, role);
		if (existsSync(join(dir, '.astro', 'dev.json')))
			spawnSync('pnpm', ['exec', 'astro', 'dev', 'stop'], { cwd: dir, stdio: 'inherit' });
	}
}

function list() {
	const review = current();
	const state = readState(root, review);
	const view = compose(root, review, state.choices);
	console.log(`Review "${review}", base ${baseOf(root, review).slice(0, 7)}`);
	for (const p of listProposals(root, review)) {
		const on = view.applied[p.id];
		const letters = Object.keys(p.variants).join('/');
		const needs = p.requires.length ? ` requires ${p.requires.join(', ')}` : '';
		console.log(`${on ? `[${on}]` : '[ ]'} ${p.id} (${letters}) ${p.title}${needs}`);
	}
	for (const c of view.conflicts)
		console.log(
			`OUT ${c.id}-${c.letter}: same lines as ${c.with.join(', ')} in ${c.files.join(', ')}`
		);
}

const branchOf = (review: string, name: string) => `review/${review}/${name}`;
const exists = (ref: string) => {
	try {
		git(root, ['rev-parse', '--verify', '--quiet', ref]);
		return true;
	} catch {
		return false;
	}
};

function edit(name: string, on?: string) {
	const review = current();
	if (!/^p\d+-[a-z]$/.test(name ?? '')) fail('pnpm review edit p23-a [--on p19-a]');
	const branch = branchOf(review, name);
	const dir = ensureWorktree('author', baseOf(root, review));
	if (git(dir, ['status', '--porcelain']))
		fail(`${dir} has uncommitted changes: commit or discard them first`);
	if (!exists(branch)) {
		const from = on ? branchOf(review, on) : baseOf(root, review);
		if (on && !exists(from)) fail(`${from} does not exist`);
		git(dir, ['checkout', '--quiet', '-b', branch, from]);
	} else git(dir, ['checkout', '--quiet', branch]);
	console.log(`${dir} is on ${branch}. Commit there; the first commit's message is the proposal:
  ${name.split('-')[0]}: <title>

  <body>

  Proposal-Group: <area>
  Proposal-Scope: element | site
  Proposal-Why: <the problem>
  Proposal-From: <who found it>
  Proposal-Variant: <what this variant does>
  Proposal-Anchor: <CSS selector, for a change the markup does not show>
  Proposal-Page: <where to see it, as /it/progetti/relay; more, separated by commas>`);
}

function resolveConflict(names: string[]) {
	const review = current();
	if (names.length < 2) fail('pnpm review resolve p6-a p60-a');
	const sorted = [...names].sort();
	const branch = branchOf(review, sorted.join('+'));
	const dir = ensureWorktree('author', baseOf(root, review));
	if (git(dir, ['status', '--porcelain'])) fail(`${dir} has uncommitted changes`);
	git(dir, ['checkout', '--quiet', '-B', branch, branchOf(review, sorted[0])]);
	const merge = spawnSync(
		'git',
		['merge', '--no-ff', '--no-edit', ...sorted.slice(1).map((n) => branchOf(review, n))],
		{ cwd: dir, stdio: 'inherit' }
	);
	console.log(
		merge.status === 0
			? `${branch} merged without conflicts: nothing to resolve.`
			: `Resolve the conflicts in ${dir}, then: git add -A && git commit --no-edit`
	);
}

function removeProposal(review: string, id: string) {
	for (const ref of git(root, [
		'for-each-ref',
		'--format=%(refname:short)',
		`refs/heads/review/${review}/`
	]).split('\n')) {
		const name = ref.split('/').at(-1) ?? '';
		if (name.split('+').some((part) => part.startsWith(`${id}-`))) git(root, ['branch', '-D', ref]);
	}
	const state = readState(root, review);
	delete state.choices[id];
	for (const preset of Object.values(state.presets)) delete preset[id];
	writeState(root, review, state);
}

function accept(id: string, letter = 'a') {
	const review = current();
	const branch = branchOf(review, `${id}-${letter}`);
	if (!exists(branch)) fail(`${branch} does not exist`);
	if (git(root, ['branch', '--show-current']) !== 'main') fail(`${root} is not on main`);
	if (git(root, ['status', '--porcelain', '--untracked-files=no']))
		fail(`${root} has uncommitted changes`);
	// Its resolutions go with it: what they resolved is learned first, so the sync replays it
	// on the proposals they joined it with.
	const dir = ensureWorktree('author', baseOf(root, review));
	if (git(dir, ['status', '--porcelain'])) fail(`${dir} has uncommitted changes`);
	for (const ref of git(root, [
		'for-each-ref',
		'--format=%(refname:short)',
		`refs/heads/${branchOf(review, '')}`
	]).split('\n'))
		if (parseResolutionName(ref.split('/').at(-1) ?? '')?.includes(`${id}-${letter}`))
			learnResolution(dir, ref);
	git(dir, ['checkout', '--quiet', '--detach', baseOf(root, review)]);
	run(root, 'git', ['cherry-pick', `${baseOf(root, review)}..${branch}`]);
	removeProposal(review, id);
	console.log(`${id}-${letter} is on main. pnpm review sync moves the other proposals onto it.`);
}

function sync() {
	const review = current();
	const oldBase = baseOf(root, review);
	const newBase = git(root, ['rev-parse', 'main']);
	if (oldBase === newBase) return console.log('The base is main already.');
	const dir = ensureWorktree('author', oldBase);
	if (git(dir, ['status', '--porcelain'])) fail(`${dir} has uncommitted changes`);
	const proposals = listProposals(root, review);
	const tips = new Map<string, { old: string; now: string }>();
	const refs = git(root, [
		'for-each-ref',
		'--format=%(refname:short) %(objectname)',
		`refs/heads/review/${review}/`
	])
		.split('\n')
		.filter(Boolean)
		.map((line) => line.split(' '));
	const resolutions = refs.filter(([ref]) => parseResolutionName(ref.split('/').at(-1)!));
	const variants = refs.filter((entry) => !resolutions.includes(entry));
	// Required proposals first, so a branch grown on another moves onto its new tip.
	const order = (ref: string) => {
		const id = ref.split('/').at(-1)!.split('-')[0];
		return proposals.find((p) => p.id === id)?.requires.length ?? 99;
	};
	for (const [ref, oid] of variants.sort((a, b) => order(a[0]) - order(b[0]))) {
		const id = ref.split('/').at(-1)!.split('-')[0];
		const requires = proposals.find((p) => p.id === id)?.requires ?? [];
		const parent = [...tips.entries()].find(([r]) =>
			requires.some((req) => r.endsWith(`/${req}-a`))
		);
		const [onto, upstream] = parent ? [parent[1].now, parent[1].old] : [newBase, oldBase];
		// A conflict with a proposal accepted on main was resolved once: rerere knows it.
		if (!rebaseKnown(dir, onto, upstream, ref))
			fail(`${ref} does not rebase cleanly on main: rebase it by hand in ${dir}, then sync again`);
		tips.set(ref, { old: oid, now: git(root, ['rev-parse', ref]) });
	}
	// A resolution is a merge: rebasing it would flatten it and meet its conflict again.
	for (const [ref] of resolutions) {
		const parts = parseResolutionName(ref.split('/').at(-1)!)!.map((n) => branchOf(review, n));
		try {
			rebuildResolution(dir, ref, parts);
		} catch (error) {
			fail(`${(error as Error).message} (in ${dir}), then sync again`);
		}
	}
	git(dir, ['checkout', '--quiet', '--detach', newBase]);
	setBase(root, review, newBase);
	const baseDir = worktreeDir(root, 'base');
	if (existsSync(baseDir)) git(baseDir, ['checkout', '--quiet', '--detach', newBase]);
	console.log(
		`Base moved to ${newBase.slice(0, 7)}. The view recomposes on the next toggle; restart ` +
			`the review (stop, start ${review}) when the base changed the review's own code.`
	);
}

switch (command) {
	case 'start':
		await start(args[0]);
		break;
	case 'stop':
		stop();
		break;
	case 'list':
		list();
		break;
	case 'edit':
		edit(args[0], args[1] === '--on' ? args[2] : undefined);
		break;
	case 'resolve':
		resolveConflict(args);
		break;
	case 'accept':
		accept(args[0], args[1]);
		break;
	case 'drop':
		removeProposal(current(), args[0]);
		break;
	case 'sync':
		sync();
		break;
	default:
		fail(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]);
}
