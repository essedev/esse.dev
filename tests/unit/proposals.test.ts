import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lcsPairs, wordDiff } from '../../integrations/proposals/diff';
import {
	chosen,
	effectiveChoices,
	parseVariantKey,
	pickVariant,
	proposalTokens,
	resetUsed,
	usedProposals
} from '../../src/lib/proposals';
import { proposals } from '../../src/proposals';

describe('parseVariantKey', () => {
	it('reads a proposal without a letter as its variant a', () => {
		expect(parseVariantKey('it.p23')).toEqual({ base: 'it', proposal: 'p23', variant: 'a' });
	});

	it('reads the letter of another variant', () => {
		expect(parseVariantKey('en.p7-b')).toEqual({ base: 'en', proposal: 'p7', variant: 'b' });
	});

	it('leaves an original alone', () => {
		expect(parseVariantKey('it')).toBeNull();
		expect(parseVariantKey('it.draft')).toBeNull();
	});
});

describe('effectiveChoices', () => {
	it('puts the override on top of the saved choices', () => {
		expect(
			effectiveChoices({ choices: { p1: 'a', p2: 'b' }, override: { p1: null, p3: 'a' } })
		).toEqual({ p2: 'b', p3: 'a' });
	});
});

// The state file is read from the working directory, as the dev server does from the repo root.
describe('choices from the state file', () => {
	const cwd = process.cwd();
	let dir: string;
	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), 'proposals-'));
		process.chdir(dir);
		resetUsed();
	});
	afterEach(() => {
		process.chdir(cwd);
		rmSync(dir, { recursive: true });
	});
	const save = (state: object) => writeFileSync('.proposals.json', JSON.stringify(state));

	it('shows the originals without a state file', () => {
		expect(chosen('p1')).toBeNull();
		expect(proposalTokens()).toBeUndefined();
	});

	it('picks the variant that is on, and records every proposal it asked', () => {
		save({ choices: { p2: 'b' } });
		const variants = [
			{ proposal: 'p1', variant: 'a', value: 'p1a' },
			{ proposal: 'p2', variant: 'a', value: 'p2a' },
			{ proposal: 'p2', variant: 'b', value: 'p2b' }
		];
		expect(pickVariant('original', variants)).toBe('p2b');
		expect(usedProposals()).toEqual(['p1', 'p2']);
	});

	it('names each proposal on and its variant for the styles', () => {
		save({ choices: { p19: 'b' }, override: { p57: 'a' } });
		expect(proposalTokens()).toBe('p19 p19-b p57 p57-a');
	});

	it('fails on a broken state file instead of showing the originals', () => {
		writeFileSync('.proposals.json', '{ broken');
		expect(() => chosen('p1')).toThrow();
	});
});

describe('the registry', () => {
	it('has unique ids, each with at least variant a', () => {
		const ids = proposals.map((p) => p.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const p of proposals) {
			expect(p.id).toMatch(/^p\d+$/);
			expect(Object.keys(p.variants)).toContain('a');
		}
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
