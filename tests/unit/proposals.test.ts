import { execFileSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lcsPairs, wordDiff } from '../../integrations/proposals/diff';
import {
	changesTo,
	compose,
	ensureReview,
	git,
	learnResolution,
	listProposals,
	parseResolutionName,
	parseTrailers,
	moveHead,
	parseVariantName,
	rebaseKnown,
	rebuildResolution,
	writeChanges
} from '../../integrations/proposals/git';

describe('branch names', () => {
	it('reads a variant branch', () => {
		expect(parseVariantName('p23-b')).toEqual({ id: 'p23', letter: 'b' });
		expect(parseVariantName('p23')).toBeNull();
	});

	it('reads a resolution branch as the variants it joins', () => {
		expect(parseResolutionName('p6-a+p60-a')).toEqual(['p6-a', 'p60-a']);
		expect(parseResolutionName('p6-a')).toBeNull();
	});
});

describe('parseTrailers', () => {
	it('reads every closing block of trailers, not the body', () => {
		const message =
			'p91: Boxes\n\nGroup: not a trailer, a body line\nwith more text.\n\nProposal-Group: Design\n\nCo-Authored-By: A <a@example.com>\nProposal-Page: /it, /en';
		expect(parseTrailers(message)).toEqual({
			'Proposal-Group': 'Design',
			'Co-Authored-By': 'A <a@example.com>',
			'Proposal-Page': '/it, /en'
		});
	});

	it('reads the last paragraph of a commit message', () => {
		const message =
			'p7: The email opens the mail app\n\nBody.\n\nProposal-Group: Home\nProposal-Scope: element';
		expect(parseTrailers(message)).toEqual({
			'Proposal-Group': 'Home',
			'Proposal-Scope': 'element'
		});
	});
});

// A real repository in a temp dir: the composition is git's merge, not a model of it.
describe('compose', () => {
	let repo: string;
	const write = (file: string, text: string) => writeFileSync(join(repo, file), text);
	const commit = (message: string) => {
		git(repo, ['add', '-A']);
		git(repo, ['commit', '--quiet', '-m', message]);
	};
	const branch = (name: string, from: string, file: string, text: string, trailers = '') => {
		git(repo, ['checkout', '--quiet', '-b', `review/r/${name}`, from]);
		write(file, text);
		commit(`${name.split('+')[0].split('-')[0]}: change ${name}\n\n${trailers}`);
	};
	const read = (commitish: string, file: string) => git(repo, ['show', `${commitish}:${file}`]);

	beforeAll(() => {
		repo = mkdtempSync(join(tmpdir(), 'review-'));
		git(repo, ['init', '--quiet', '-b', 'main']);
		git(repo, ['config', 'user.email', 'test@example.com']);
		git(repo, ['config', 'user.name', 'Test']);
		write('a.txt', 'one\ntwo\nthree\nfour\nfive\nsix\nseven\n');
		write('b.txt', 'b\n');
		commit('base');
		ensureReview(repo, 'r');
		branch('p1-a', 'main', 'b.txt', 'b by p1\n', 'Proposal-Group: Home\nProposal-Variant: first');
		branch('p1-b', 'main', 'b.txt', 'b by p1 b\n', 'Proposal-Variant: second');
		branch('p2-a', 'main', 'a.txt', 'one\nTWO\nthree\nfour\nfive\nsix\nseven\n');
		branch('p3-a', 'main', 'a.txt', 'one\ntwo by p3\nthree\nfour\nfive\nsix\nseven\n');
		// p4 is grown on p2: it requires it.
		branch('p4-a', 'review/r/p2-a', 'a.txt', 'one\nTWO\nthree\nfour\nfive\nsix\nSEVEN\n');
		git(repo, ['checkout', '--quiet', 'main']);
	});
	afterAll(() => rmSync(repo, { recursive: true }));

	it('reads proposals, variants and requirements from the branches', () => {
		const proposals = listProposals(repo, 'r');
		expect(proposals.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4']);
		const p1 = proposals[0];
		expect(Object.keys(p1.variants)).toEqual(['a', 'b']);
		expect(p1.group).toBe('Home');
		expect(p1.variants.b.description).toBe('second');
		expect(proposals[3].requires).toEqual(['p2']);
	});

	it('reads a grown variant from its own commits, not from the proposal it grows on', () => {
		const p4 = listProposals(repo, 'r')[3];
		expect(p4.title).toBe('change p4-a');
		expect(p4.variants.a.lines).toContain('SEVEN');
		expect(p4.variants.a.lines).not.toContain('TWO');
	});

	it('merges the chosen variants, each alone or together', () => {
		const view = compose(repo, 'r', { p1: 'b', p2: 'a' });
		expect(view.conflicts).toEqual([]);
		expect(read(view.commit, 'b.txt')).toBe('b by p1 b');
		expect(read(view.commit, 'a.txt')).toContain('TWO');
	});

	it('brings in a required proposal', () => {
		const view = compose(repo, 'r', { p4: 'a' });
		expect(view.applied).toEqual({ p2: 'a', p4: 'a' });
		expect(read(view.commit, 'a.txt')).toContain('SEVEN');
	});

	it('leaves out a proposal that meets another on the same lines, and says why', () => {
		const view = compose(repo, 'r', { p2: 'a', p3: 'a' });
		expect(view.applied).toEqual({ p2: 'a' });
		expect(view.conflicts).toEqual([{ id: 'p3', letter: 'a', with: ['p2'], files: ['a.txt'] }]);
	});

	it('joins them through their resolution branch once it exists', () => {
		branch(
			'p2-a+p3-a',
			'review/r/p2-a',
			'a.txt',
			'one\nTWO by p3\nthree\nfour\nfive\nsix\nseven\n'
		);
		git(repo, ['checkout', '--quiet', 'main']);
		const view = compose(repo, 'r', { p2: 'a', p3: 'a' });
		expect(view.conflicts).toEqual([]);
		expect(read(view.commit, 'a.txt')).toContain('TWO by p3');
		// Each alone still applies on its own.
		expect(read(compose(repo, 'r', { p3: 'a' }).commit, 'a.txt')).toContain('two by p3');
	});

	it('gives the same commit for the same choices, whenever it runs', () => {
		const at = (seconds: number) => {
			process.env.GIT_AUTHOR_DATE = process.env.GIT_COMMITTER_DATE = `@${seconds} +0000`;
			return compose(repo, 'r', { p1: 'b', p2: 'a' }).commit;
		};
		try {
			expect(at(1000)).toBe(at(2000));
		} finally {
			delete process.env.GIT_AUTHOR_DATE;
			delete process.env.GIT_COMMITTER_DATE;
		}
	});

	it('does not touch the checked-out files', () => {
		compose(repo, 'r', { p1: 'a' });
		expect(execFileSync('git', ['status', '--porcelain'], { cwd: repo, encoding: 'utf8' })).toBe(
			''
		);
	});
});

describe('writeChanges', () => {
	let repo: string;
	const at = (file: string) => join(repo, file);
	const status = () => git(repo, ['status', '--porcelain']);

	beforeAll(() => {
		repo = mkdtempSync(join(tmpdir(), 'review-'));
		git(repo, ['init', '--quiet', '-b', 'main']);
		git(repo, ['config', 'user.email', 'test@example.com']);
		git(repo, ['config', 'user.name', 'Test']);
		mkdirSync(at('gone'));
		writeFileSync(at('kept.txt'), 'before\n');
		writeFileSync(at('gone/old.txt'), 'old\n');
		git(repo, ['add', '-A']);
		git(repo, ['commit', '--quiet', '-m', 'from']);
		git(repo, ['checkout', '--quiet', '-b', 'to']);
		writeFileSync(at('kept.txt'), 'after\n');
		rmSync(at('gone'), { recursive: true });
		mkdirSync(at('new'));
		writeFileSync(at('new/added.txt'), 'added\n');
		git(repo, ['add', '-A']);
		git(repo, ['commit', '--quiet', '-m', 'to']);
		git(repo, ['checkout', '--quiet', '--detach', 'main']);
	});
	afterAll(() => rmSync(repo, { recursive: true }));

	it('brings a worktree to a commit, editing files in place', () => {
		const inode = statSync(at('kept.txt')).ino;
		const target = git(repo, ['rev-parse', 'to']);
		const changes = changesTo(repo, target);
		expect(changes.map((change) => change.path).sort()).toEqual([
			'gone/old.txt',
			'kept.txt',
			'new/added.txt'
		]);
		writeChanges(repo, changes);
		moveHead(repo, target);
		expect(readFileSync(at('kept.txt'), 'utf8')).toBe('after\n');
		// The same file, not a new one: the dev server's watcher keeps seeing it.
		expect(statSync(at('kept.txt')).ino).toBe(inode);
		expect(readFileSync(at('new/added.txt'), 'utf8')).toBe('added\n');
		expect(existsSync(at('gone'))).toBe(false);
		expect(git(repo, ['rev-parse', 'HEAD'])).toBe(target);
		expect(status()).toBe('');
	});
});

describe('lcsPairs', () => {
	it('matches the longest common subsequence', () => {
		const same = (x: string, y: string) => x === y;
		expect(lcsPairs([...'abcd'], [...'xbcy'], same)).toEqual([
			[1, 1],
			[2, 2]
		]);
	});
});

describe('wordDiff', () => {
	it('keeps the common words and marks the changed ones', () => {
		expect(wordDiff('the old box', 'the new box')).toEqual([
			{ kind: '=', text: 'the ' },
			{ kind: '-', text: 'old' },
			{ kind: '+', text: 'new' },
			{ kind: '=', text: ' box' }
		]);
	});

	it('marks a text that appears from nothing as added', () => {
		expect(wordDiff('', 'new text')).toEqual([{ kind: '+', text: 'new text' }]);
	});
});

// After a sync the variants sit on a new base: their resolution must follow without asking
// for the same conflict again.
describe('rebuildResolution', () => {
	let repo: string;
	const write = (file: string, text: string) => writeFileSync(join(repo, file), text);
	const commit = (message: string) => {
		git(repo, ['add', '-A']);
		git(repo, ['commit', '--quiet', '-m', message]);
	};
	const read = (commitish: string, file: string) => git(repo, ['show', `${commitish}:${file}`]);
	const A = 'review/r/p1-a';
	const B = 'review/r/p2-a';
	const JOIN = 'review/r/p1-a+p2-a';

	// A fresh repository per test: each one moves the branches.
	beforeEach(() => {
		repo = mkdtempSync(join(tmpdir(), 'review-'));
		git(repo, ['init', '--quiet', '-b', 'main']);
		git(repo, ['config', 'user.email', 'test@example.com']);
		git(repo, ['config', 'user.name', 'Test']);
		write('a.txt', 'one\ntwo\nthree\n');
		write('c.txt', 'c\n');
		commit('base');
		git(repo, ['checkout', '--quiet', '-b', A]);
		write('a.txt', 'one\nTWO by p1\nthree\n');
		commit('p1: change');
		git(repo, ['checkout', '--quiet', '-b', B, 'main']);
		write('a.txt', 'one\ntwo by p2\nthree\n');
		commit('p2: change');
		git(repo, ['checkout', '--quiet', '-b', JOIN, A]);
		expect(() => git(repo, ['merge', '--no-ff', '--no-edit', B])).toThrow();
		write('a.txt', 'one\nTWO by both\nthree\n');
		commit('resolved');
		write('d.txt', 'after the merge\n');
		commit('a fix after the merge');
		// main moves on, in a file the proposals do not touch, and the variants follow it.
		git(repo, ['checkout', '--quiet', 'main']);
		write('c.txt', 'c on main\n');
		commit('main moves');
		git(repo, ['rebase', '--quiet', 'main', A]);
		git(repo, ['rebase', '--quiet', 'main', B]);
		git(repo, ['checkout', '--quiet', '--detach', 'main']);
	});
	afterEach(() => rmSync(repo, { recursive: true }));

	it('merges the new tips with the old resolution and the commits after it', () => {
		rebuildResolution(repo, JOIN, [A, B]);
		expect(read(JOIN, 'a.txt')).toBe('one\nTWO by both\nthree');
		expect(read(JOIN, 'c.txt')).toBe('c on main');
		expect(read(JOIN, 'd.txt')).toBe('after the merge');
		const merge = git(repo, ['rev-list', '--first-parent', '--merges', '-n1', JOIN]);
		const parents = git(repo, ['rev-list', '--parents', '-n1', merge]).split(' ').slice(1);
		expect(parents).toEqual([git(repo, ['rev-parse', A]), git(repo, ['rev-parse', B])]);
	});

	it('rebases a variant over one accepted on main, with the resolution they shared', () => {
		learnResolution(repo, JOIN);
		const upstream = git(repo, ['rev-parse', 'main']);
		git(repo, ['checkout', '--quiet', 'main']);
		git(repo, ['cherry-pick', `main..${A}`]);
		git(repo, ['checkout', '--quiet', '--detach', 'main']);
		expect(rebaseKnown(repo, 'main', upstream, B)).toBe(true);
		expect(read(B, 'a.txt')).toBe('one\nTWO by both\nthree');
		git(repo, ['checkout', '--quiet', '--detach', 'main']);
	});

	it('leaves the branch where it was when the conflict is a new one', () => {
		git(repo, ['checkout', '--quiet', B]);
		write('a.txt', 'one\ntwo by p2, again\nthree\n');
		commit('p2: changed again');
		git(repo, ['checkout', '--quiet', '--detach', 'main']);
		const before = git(repo, ['rev-parse', JOIN]);
		expect(() => rebuildResolution(repo, JOIN, [A, B])).toThrow(/new conflict/);
		expect(git(repo, ['rev-parse', JOIN])).toBe(before);
		expect(git(repo, ['status', '--porcelain'])).toBe('');
	});
});
