/**
 * A review's proposals as git branches (DECISIONS #50). Each variant of a proposal is a branch
 * `review/<review>/p23-a` grown from the review's base (`refs/review/<review>/base`) and
 * written as plain code; a view of the site is the base with the chosen branches merged in
 * memory (`git merge-tree`), so no file is touched until the result is checked out. Two
 * proposals that touch the same lines merge through a resolution branch
 * `review/<review>/p6-a+p60-a`, written once. Used by `scripts/review.ts` and by the
 * overlay's dev server.
 */
import { execFileSync } from 'node:child_process';
import {
	chmodSync,
	existsSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmdirSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

/** The variant chosen for each proposal that is on, by id: `{ p23: 'a' }`. */
export type Choices = Record<string, string>;

/** One variant of a proposal: its branch and what it changes. */
export interface Variant {
	letter: string;
	branch: string;
	/** What this variant does, from its `Proposal-Variant` trailer. */
	description: string;
	/** The files it changes, relative to the repo root. */
	files: string[];
	/** The text of the lines it adds and removes, to tell which proposal a changed text is from. */
	lines: string;
}

/** A proposal, read from its branches' first commit. */
export interface Proposal {
	/** `p` and a number. */
	id: string;
	title: string;
	group: string;
	/** `element`: marked where it changes the page. `site`: in the corner panel. */
	scope: 'element' | 'site';
	why: string;
	from: string[];
	/** A selector the overlay marks when the markup does not show the change (a style). */
	anchor?: string;
	/** Where to see it, from its `Proposal-Page` trailer: paths, as `/it/progetti/relay`. */
	pages: string[];
	variants: Record<string, Variant>;
	/** Proposals this one is grown on: they are on whenever it is. */
	requires: string[];
}

/** A proposal that could not join the view: its lines meet another's, with no resolution. */
export interface Conflict {
	id: string;
	letter: string;
	/** The proposals already in the view that touch the same files. */
	with: string[];
	files: string[];
}

/** A composed view: the commit to check out and what made it in. */
export interface View {
	commit: string;
	/** The choices that are in the view, the required ones included. */
	applied: Choices;
	conflicts: Conflict[];
}

/** What the review keeps between runs, in the git common dir. */
export interface ReviewState {
	choices: Choices;
	presets: Record<string, Choices>;
}

/** Runs git and returns its output without the final newline. */
export function git(
	cwd: string,
	args: string[],
	input?: string,
	env?: Record<string, string>
): string {
	return execFileSync('git', args, {
		cwd,
		encoding: 'utf8',
		input,
		env: env && { ...process.env, ...env },
		stdio: ['pipe', 'pipe', 'pipe'],
		maxBuffer: 64 * 1024 * 1024
	}).trimEnd();
}

/** The main checkout of the repo, from any of its worktrees. */
export function repoRoot(cwd: string): string {
	return dirname(resolve(cwd, git(cwd, ['rev-parse', '--git-common-dir'])));
}

/** Where a review's worktrees live: next to the repo, `<repo>-review/<role>`. */
export function worktreeDir(root: string, role: 'view' | 'base' | 'author'): string {
	return join(dirname(root), `${basename(root)}-review`, role);
}

const baseRef = (review: string) => `refs/review/${review}/base`;
const branchPrefix = (review: string) => `review/${review}/`;

/** The base commit of a review. */
export function baseOf(root: string, review: string): string {
	return git(root, ['rev-parse', baseRef(review)]);
}

/** Starts a review on a commit (main by default), or does nothing if it exists. */
export function ensureReview(root: string, review: string, from = 'main'): string {
	try {
		return baseOf(root, review);
	} catch {
		git(root, ['update-ref', baseRef(review), git(root, ['rev-parse', from])]);
		return baseOf(root, review);
	}
}

/** Moves a review's base, after its proposals were rebased on it. */
export function setBase(root: string, review: string, commit: string): void {
	git(root, ['update-ref', baseRef(review), commit]);
}

const statePath = (root: string, review: string) =>
	join(resolve(root, git(root, ['rev-parse', '--git-common-dir'])), 'review', `${review}.json`);

/** The saved choices and presets of a review. */
export function readState(root: string, review: string): ReviewState {
	const path = statePath(root, review);
	if (!existsSync(path)) return { choices: {}, presets: {} };
	return {
		presets: {},
		...(JSON.parse(readFileSync(path, 'utf8')) as Partial<ReviewState>)
	} as ReviewState;
}

/** Saves the choices and presets of a review. */
export function writeState(root: string, review: string, state: ReviewState): void {
	const path = statePath(root, review);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, `${JSON.stringify(state, null, '\t')}\n`);
}

const succeeds = (cwd: string, args: string[]) => {
	try {
		git(cwd, args);
		return true;
	} catch {
		return false;
	}
};

const RERERE = ['-c', 'rerere.enabled=true', '-c', 'rerere.autoUpdate=true'];

/**
 * Teaches git rerere the conflicts a resolution branch resolved by hand, by replaying its
 * merge in the worktree `dir`: a later merge or rebase that meets them applies the same
 * resolution. The merge commit it learned from, or null when the branch has none.
 */
export function learnResolution(dir: string, ref: string): string | null {
	const merge = git(dir, ['rev-list', '--first-parent', '--merges', '-n1', ref]);
	if (!merge) return null;
	const [first, ...others] = git(dir, ['rev-list', '--parents', '-n1', merge]).split(' ').slice(1);
	git(dir, ['checkout', '--quiet', '--detach', first]);
	if (!succeeds(dir, [...RERERE, 'merge', '--no-ff', '--no-edit', ...others])) {
		git(dir, [...RERERE, 'rerere']);
		git(dir, ['checkout', merge, '--', '.']);
		git(dir, [...RERERE, 'rerere']);
		git(dir, ['reset', '--quiet', '--hard']);
	}
	return merge;
}

/**
 * A branch rebased with `git rebase --onto`, in the worktree `dir`, going on past the
 * conflicts git rerere resolves. False, with the branch where it was, at a conflict it does
 * not know.
 */
export function rebaseKnown(dir: string, onto: string, upstream: string, ref: string): boolean {
	const editor = { GIT_EDITOR: 'true' };
	let done = succeeds(dir, [...RERERE, 'rebase', '--quiet', '--onto', onto, upstream, ref]);
	while (!done && !git(dir, ['diff', '--name-only', '--diff-filter=U'])) {
		try {
			git(dir, [...RERERE, 'rebase', '--continue'], undefined, editor);
			done = true;
		} catch {
			// A later commit met another conflict: the loop looks at it.
			if (!existsSync(gitPath(dir, 'rebase-merge'))) break;
		}
	}
	if (!done) succeeds(dir, ['rebase', '--abort']);
	return done;
}

const gitPath = (dir: string, name: string) =>
	resolve(dir, git(dir, ['rev-parse', '--git-path', name]));

/**
 * A resolution branch merged again on its variants' new tips, in the worktree `dir`, keeping
 * the conflicts resolved by hand. A rebase would replay the variants one over the other and
 * meet the same conflict with no resolution: here the old merge teaches git rerere its
 * resolution, which then applies to the new merge. Commits made after the merge follow it.
 * Throws, with the branch where it was, when the new merge meets a conflict the old one did
 * not have.
 */
export function rebuildResolution(dir: string, ref: string, parts: string[]): void {
	const oldTip = git(dir, ['rev-parse', ref]);
	const merge = learnResolution(dir, ref);
	if (!merge) throw new Error(`${ref} has no merge to rebuild`);
	const after = git(dir, ['rev-list', '--reverse', `${merge}..${oldTip}`])
		.split('\n')
		.filter(Boolean);
	git(dir, ['checkout', '--quiet', '-B', ref, parts[0]]);
	const merged =
		succeeds(dir, [...RERERE, 'merge', '--no-ff', '--no-edit', ...parts.slice(1)]) ||
		(!git(dir, ['diff', '--name-only', '--diff-filter=U']) &&
			succeeds(dir, ['commit', '--quiet', '--no-edit']));
	const carried = merged && after.every((c) => succeeds(dir, ['cherry-pick', c]));
	if (carried) return;
	succeeds(dir, ['merge', '--abort']);
	succeeds(dir, ['cherry-pick', '--abort']);
	git(dir, ['reset', '--quiet', '--hard', oldTip]);
	throw new Error(`${ref} meets a new conflict: resolve it again with pnpm review resolve`);
}

/** A variant branch's name, read: `p23-a`. Null for any other branch. */
export function parseVariantName(name: string): { id: string; letter: string } | null {
	const match = /^(p\d+)-([a-z])$/.exec(name);
	return match ? { id: match[1], letter: match[2] } : null;
}

/** A resolution branch's name, read: `p6-a+p60-a` is the variants it joins. */
export function parseResolutionName(name: string): string[] | null {
	const parts = name.split('+');
	return parts.length > 1 && parts.every((p) => parseVariantName(p)) ? parts : null;
}

/** The trailers of a commit message, as a map from key to value; the last one wins. */
export function parseTrailers(message: string): Record<string, string> {
	const out: Record<string, string> = {};
	// Every closing paragraph made only of trailers counts: a `Co-Authored-By` block of its own
	// after the proposal's would otherwise hide them. The subject never does.
	for (const paragraph of message
		.trim()
		.split(/\n\s*\n/)
		.slice(1)
		.reverse()) {
		const matches = paragraph.split('\n').map((line) => /^([A-Za-z-]+):\s*(.*)$/.exec(line.trim()));
		if (matches.some((m) => !m)) break;
		for (const m of matches) out[m![1]] ??= m![2];
	}
	return out;
}

const branches = (root: string, review: string) =>
	git(root, [
		'for-each-ref',
		'--format=%(refname:short) %(objectname)',
		`refs/heads/${branchPrefix(review)}`
	])
		.split('\n')
		.filter(Boolean)
		.map((line) => {
			const [ref, oid] = line.split(' ');
			return { name: ref.slice(branchPrefix(review).length), ref, oid };
		});

let cache: { key: string; proposals: Proposal[] } | null = null;

/** The proposals of a review, from their branches. Cached until a branch moves. */
export function listProposals(root: string, review: string): Proposal[] {
	const base = baseOf(root, review);
	const all = branches(root, review);
	const key = `${base} ${all.map((b) => `${b.ref}:${b.oid}`).join(' ')}`;
	if (cache?.key === key) return cache.proposals;

	const byId = new Map<string, Proposal>();
	const variants = all.flatMap((b) => {
		const parsed = parseVariantName(b.name);
		return parsed ? [{ ...b, ...parsed }] : [];
	});
	for (const v of variants) {
		// A variant grown on another proposal starts after that proposal's tip: its own first
		// commit carries the message, and its files and lines are counted from there, or it
		// would take the other's title and changes as its own.
		const history = new Set(git(root, ['rev-list', `${base}..${v.ref}`]).split('\n'));
		const grownOn = variants.filter((o) => o.id !== v.id && history.has(o.oid)).map((o) => o.ref);
		const first = git(root, ['rev-list', '--reverse', v.ref, '--not', base, ...grownOn]).split(
			'\n'
		)[0];
		if (!first) continue;
		const from = `${first}^`;
		const message = git(root, ['log', '-1', '--format=%B', first]);
		const trailers = parseTrailers(message);
		const subject = message.split('\n')[0].replace(/^p\d+[a-z]?:\s*/, '');
		const files = git(root, ['diff', '--name-only', from, v.ref]).split('\n').filter(Boolean);
		const lines = git(root, ['diff', '--unified=0', '--no-color', from, v.ref])
			.split('\n')
			.filter((line) => /^[+-]/.test(line) && !/^(\+\+\+|---) /.test(line))
			.map((line) => line.slice(1))
			.join('\n');
		const proposal = byId.get(v.id) ?? {
			id: v.id,
			title: subject,
			group: trailers['Proposal-Group'] ?? 'Other',
			scope: trailers['Proposal-Scope'] === 'site' ? 'site' : 'element',
			why: trailers['Proposal-Why'] ?? '',
			from: (trailers['Proposal-From'] ?? '')
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean),
			anchor: trailers['Proposal-Anchor'],
			pages: (trailers['Proposal-Page'] ?? '')
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean),
			variants: {},
			requires: []
		};
		// The title and the fields of the proposal come from variant a, when it exists.
		if (v.letter === 'a' && byId.has(v.id)) {
			Object.assign(proposal, { title: subject, why: trailers['Proposal-Why'] ?? proposal.why });
		}
		proposal.variants[v.letter] = {
			letter: v.letter,
			branch: v.ref,
			description: trailers['Proposal-Variant'] ?? subject,
			files,
			lines
		};
		byId.set(v.id, proposal);
	}
	// A variant grown on another proposal's branch requires it: that tip is in its history.
	for (const v of variants) {
		const history = new Set(git(root, ['rev-list', `${base}..${v.ref}`]).split('\n'));
		const p = byId.get(v.id);
		if (!p) continue;
		for (const other of variants)
			if (other.id !== v.id && history.has(other.oid) && !p.requires.includes(other.id))
				p.requires.push(other.id);
	}
	const proposals = [...byId.values()].sort(
		(a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1))
	);
	cache = { key, proposals };
	return proposals;
}

/**
 * The result of merging a branch into a commit in memory: a tree, or the conflicted files. The
 * merge base comes from history, so a branch grown on a proposal already merged (one that
 * requires it, a resolution) merges from there and not from the review's base.
 */
function mergeTree(root: string, ours: string, theirs: string) {
	try {
		const out = git(root, [
			'merge-tree',
			'--write-tree',
			'--name-only',
			'--no-messages',
			ours,
			theirs
		]);
		return { tree: out.split('\n')[0], conflicts: [] as string[] };
	} catch (error) {
		const e = error as { status?: number; stdout?: string };
		// Exit 1 is a conflict: the tree line, then the conflicted files.
		if (e.status !== 1 || !e.stdout) throw error;
		const [, ...files] = e.stdout.trim().split('\n');
		return { tree: null, conflicts: files.filter(Boolean) };
	}
}

// A real merge commit, both parents kept: the next merge finds its base through it.
// A fixed date makes a composition a function of its inputs: the same choices give the same
// commit, which the view has already checked out, instead of a new one at every request.
const FIXED_DATE = { GIT_AUTHOR_DATE: '@0 +0000', GIT_COMMITTER_DATE: '@0 +0000' };

const mergeCommit = (root: string, tree: string, ours: string, theirs: string, message: string) =>
	git(root, ['commit-tree', tree, '-p', ours, '-p', theirs, '-m', message], undefined, FIXED_DATE);

/**
 * The view for a set of choices: the base with each chosen branch merged in order, required
 * proposals first. A proposal that meets another on the same lines joins through their
 * resolution branch, or stays out and is reported.
 */
export function compose(root: string, review: string, choices: Choices): View {
	const base = baseOf(root, review);
	const proposals = listProposals(root, review);
	const byId = new Map(proposals.map((p) => [p.id, p]));
	const resolutions = branches(root, review).flatMap((b) => {
		const parts = parseResolutionName(b.name);
		return parts ? [{ ref: b.ref, parts }] : [];
	});

	// The chosen proposals and the ones they require, each once, required ones first.
	const wanted: Choices = {};
	const visit = (id: string, letter: string) => {
		const p = byId.get(id);
		if (!p || wanted[id]) return;
		for (const r of p.requires) visit(r, choices[r] ?? Object.keys(byId.get(r)?.variants ?? {})[0]);
		if (p.variants[letter]) wanted[id] = letter;
	};
	for (const p of proposals) if (choices[p.id]) visit(p.id, choices[p.id]);

	let head = base;
	const applied: Choices = {};
	const conflicts: Conflict[] = [];
	for (const [id, letter] of Object.entries(wanted)) {
		const variant = byId.get(id)!.variants[letter];
		let merged = mergeTree(root, head, variant.branch);
		let merging = variant.branch;
		if (!merged.tree) {
			// A resolution written for this variant and some already in the view.
			const here = new Set([
				...Object.entries(applied).map(([i, l]) => `${i}-${l}`),
				`${id}-${letter}`
			]);
			const resolution = resolutions.find(
				(r) => r.parts.includes(`${id}-${letter}`) && r.parts.every((part) => here.has(part))
			);
			if (resolution) {
				merged = mergeTree(root, head, resolution.ref);
				merging = resolution.ref;
			}
		}
		if (!merged.tree) {
			conflicts.push({
				id,
				letter,
				files: merged.conflicts,
				with: Object.keys(applied).filter((other) =>
					byId.get(other)!.variants[applied[other]].files.some((f) => merged.conflicts.includes(f))
				)
			});
			continue;
		}
		head = mergeCommit(root, merged.tree, head, merging, `review ${review}: ${id}-${letter}`);
		applied[id] = letter;
	}
	return { commit: head, applied, conflicts };
}

/** A file that differs between a worktree's HEAD and a commit, as it is in the commit. */
export interface FileChange {
	path: string;
	/** The blob it becomes, `null` when the commit removes it. */
	blob: string | null;
	mode: string;
}

/** Refuses to go on over changes made by hand in a worktree. */
export function assertClean(worktree: string): void {
	if (git(worktree, ['status', '--porcelain', '--untracked-files=no']))
		throw new Error(
			`${worktree} has uncommitted changes: commit them on a proposal or discard them`
		);
}

/** The files that differ between a worktree's HEAD and a commit. */
export function changesTo(worktree: string, commit: string): FileChange[] {
	const fields = git(worktree, ['diff', '--raw', '--no-renames', '-z', 'HEAD', commit]).split('\0');
	const changes: FileChange[] = [];
	// Each entry is ":<old mode> <new mode> <old blob> <new blob> <status>" then the path.
	for (let i = 0; i + 1 < fields.length; i += 2) {
		const [, mode, , blob, status] = fields[i].split(' ');
		changes.push({ path: fields[i + 1], blob: status === 'D' ? null : blob, mode });
	}
	return changes;
}

/**
 * Writes changes into a worktree's files in place. An edited file keeps its inode, as when a
 * person saves it: `git checkout` replaces files, and the dev server's watcher can lose the
 * event, leaving a module stale (the content schema, for one).
 */
export function writeChanges(worktree: string, changes: FileChange[]): void {
	for (const change of changes) {
		const path = join(worktree, change.path);
		const isLink = existsSync(path) && lstatSync(path).isSymbolicLink();
		if (!change.blob) {
			rmSync(path, { force: true });
			pruneEmpty(worktree, dirname(path));
			continue;
		}
		const content = execFileSync('git', ['cat-file', 'blob', change.blob], {
			cwd: worktree,
			maxBuffer: 64 * 1024 * 1024
		});
		mkdirSync(dirname(path), { recursive: true });
		if (change.mode === '120000') {
			rmSync(path, { force: true });
			symlinkSync(content.toString(), path);
			continue;
		}
		if (isLink) rmSync(path);
		writeFileSync(path, content);
		chmodSync(path, change.mode === '100755' ? 0o755 : 0o644);
	}
}

const pruneEmpty = (worktree: string, dir: string) => {
	for (let at = dir; at.startsWith(worktree + '/') && !readdirSync(at).length; at = dirname(at))
		rmdirSync(at);
};

/** Points a worktree's detached HEAD and index at a commit whose files are already written. */
export function moveHead(worktree: string, commit: string): void {
	git(worktree, ['update-ref', '--no-deref', 'HEAD', commit]);
	git(worktree, ['read-tree', commit]);
	git(worktree, ['update-index', '-q', '--refresh']);
}
