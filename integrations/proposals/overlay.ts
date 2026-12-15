/**
 * The review overlay (DECISIONS #50), injected in every page of a review's view worktree. It
 * compares the page with the same page on the base server, marks what changed and tells which
 * proposal changed it, with its controls on hover; the proposals of the whole site, those of
 * this page and the others sit in a panel at the bottom right. A choice composes a new view on
 * the server, which checks it out, and the page reloads.
 */
import { diffDocuments, pathOf, resolvePath, wordDiff, type Change } from './diff';
import type { Choices, Conflict, Proposal, ReviewState } from './git';

interface Snapshot extends ReviewState {
	review: string;
	/** The view and base worktrees, to read the dev server's source paths. */
	cwd: string;
	baseCwd: string;
	/** The view's composed commit. */
	commit: string;
	proposals: Proposal[];
	/** What is in the view: the choices and the proposals they require. */
	applied: Choices;
	conflicts: Conflict[];
}

interface Mark {
	proposal: Proposal;
	/** The text change it shows, when the markup has one. */
	change: Change | null;
}

let snap: Snapshot;
const marks = new Map<Element, Mark[]>();
// How many elements each proposal marks on this page.
const found = new Map<string, number>();
// This page as the view serves it, with the source marks of the dev server: in the live page
// the dev toolbar has taken them off the elements.
let served: Document | null = null;

// Per-viewer conveniences only: the choices live in the repo.
const pref = {
	get: (key: string) => {
		try {
			return localStorage.getItem(`proposals:${key}`);
		} catch {
			return null;
		}
	},
	set: (key: string, value: string) => {
		try {
			localStorage.setItem(`proposals:${key}`, value);
		} catch {
			// Storage blocked: the overlay works, it forgets the panel's layout.
		}
	}
};

// Both servers write into the markup what differs between them by construction: absolute
// paths of their own worktree (sources, images) and Vite's dependency hashes (island URLs).
// One placeholder each, or those elements would differ. The commit the boot screen names is
// the same on both already (index.ts).
const neutral = (html: string) => {
	let out = html;
	for (const dir of [snap.cwd, snap.baseCwd])
		out = out.split(dir).join('@root').split(encodeURIComponent(dir)).join('@root');
	out = out.replace(/([?&])v=[0-9a-f]{8}\b/g, '$1v=@');
	return new DOMParser().parseFromString(out, 'text/html');
};

const api = {
	state: async (): Promise<Snapshot> => {
		const response = await fetch('/__proposals/state');
		if (!response.ok) throw new Error(`/__proposals/state: ${(await response.json()).error}`);
		return response.json();
	},
	save: async (next: Partial<ReviewState>) => {
		const response = await fetch('/__proposals/state', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(next)
		});
		if (!response.ok) throw new Error(`/__proposals/state: ${(await response.json()).error}`);
	},
	page: async (url: string) => {
		const response = await fetch(url, { headers: { accept: 'text/html' } });
		return neutral(await response.text());
	}
};

const firstVariant = (p: Proposal) => Object.keys(p.variants)[0];

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace; }
.panel, .chip { position: fixed; z-index: 2147483646; color: #e7e5e4; background: #1c1917;
	border: 1px solid #44403c; border-radius: 8px; box-shadow: 0 12px 32px rgb(0 0 0 / 0.35); }
.panel { right: 16px; bottom: 16px; width: 380px; max-height: min(72vh, 680px); display: flex;
	flex-direction: column; }
.panel.closed { width: auto; }
.panel.closed .body, .panel.closed .foot { display: none; }
.head { display: flex; align-items: center; gap: 8px; padding: 8px 10px; cursor: pointer; }
.head .title { font-weight: 700; flex: 1; }
.body { overflow: auto; padding: 0 10px 8px; }
.foot { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 10px; border-top: 1px solid #44403c; }
h3 { margin: 10px 0 4px; font-weight: 700; color: #a8a29e; text-transform: uppercase;
	letter-spacing: 0.06em; font-size: 10px; }
.row { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; padding: 6px 0;
	border-top: 1px solid #292524; align-items: center; }
.row .name { cursor: default; }
.row .name.jump { cursor: pointer; text-decoration: underline dotted #78716c; }
.row .meta { grid-column: 1 / -1; color: #a8a29e; }
.warn { color: #fca5a5; }
.id { color: #fbbf24; margin-right: 6px; }
.seg { display: inline-flex; border: 1px solid #57534e; border-radius: 6px; overflow: hidden; }
.seg button { all: unset; padding: 2px 8px; cursor: pointer; color: #d6d3d1; }
.seg button + button { border-left: 1px solid #57534e; }
.seg button[aria-pressed='true'] { background: #fbbf24; color: #1c1917; font-weight: 700; }
.seg button:focus-visible, .btn:focus-visible { outline: 2px solid #fbbf24; outline-offset: 1px; }
.btn { all: unset; padding: 3px 8px; border: 1px solid #57534e; border-radius: 6px;
	cursor: pointer; color: #d6d3d1; }
.btn:hover, .seg button:hover { background: #292524; }
.seg button[aria-pressed='true']:hover { background: #f59e0b; }
.btn[aria-pressed='true'] { background: #fbbf24; border-color: #fbbf24; color: #1c1917; font-weight: 700; }
.btn[aria-pressed='true']:hover { background: #f59e0b; }
.count { color: #a8a29e; }
.busy .body, .busy .foot { opacity: 0.5; pointer-events: none; }
.chip { z-index: 2147483647; width: 360px; padding: 10px; display: none; max-height: 70vh; overflow: auto; }
.chip.open { display: block; }
.chip .item + .item { margin-top: 10px; padding-top: 10px; border-top: 1px solid #44403c; }
.chip .top { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
.label { margin-top: 6px; color: #a8a29e; font-size: 10px; text-transform: uppercase;
	letter-spacing: 0.06em; }
.chip .why { color: #a8a29e; margin: 6px 0; }
.chip .variant { color: #d6d3d1; margin: 4px 0 0; }
.diff { margin-top: 6px; padding: 6px; background: #0c0a09; border-radius: 6px;
	max-height: 160px; overflow: auto; white-space: pre-wrap; }
.diff del { color: #fca5a5; background: rgb(239 68 68 / 0.15); text-decoration: line-through; }
.label + .diff del { text-decoration: none; }
.diff ins { color: #86efac; background: rgb(34 197 94 / 0.15); text-decoration: none; }
.empty { color: #78716c; padding: 6px 0; }
details summary { cursor: pointer; color: #a8a29e; margin-top: 10px; }
`;

const MARK_CSS = `
[data-proposal-mark] { outline: 1.5px dashed #f59e0b !important; outline-offset: 3px; }
[data-proposal-mark]:hover { outline-style: solid !important; }
[data-proposal-off] { outline: 1.5px dotted #a8a29e !important; }
html[data-proposals-hide-marks] [data-proposal-mark] { outline: none !important; }
`;

function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {},
	...kids: (Node | string)[]
) {
	const node = document.createElement(tag);
	const { class: className, ...rest } = props;
	if (className) node.className = className;
	Object.assign(node, rest);
	node.append(...kids);
	return node;
}

let panelRoot: HTMLElement | null = null;

async function save(next: Partial<ReviewState>) {
	panelRoot?.classList.add('busy');
	try {
		await api.save(next).catch(async (error: unknown) => {
			// A proposal that changes the Astro config restarts the dev server mid-request: the
			// save went through, the answer did not. Reload once the server is back.
			if (!(error instanceof TypeError)) throw error;
			await back();
		});
		location.reload();
	} catch (error) {
		panelRoot?.classList.remove('busy');
		alert((error as Error).message);
	}
}

/** Resolves once the dev server answers again, after a restart. */
async function back() {
	for (let i = 0; i < 60; i++) {
		await new Promise((r) => setTimeout(r, 500));
		if (
			await fetch('/__proposals/state').then(
				(r) => r.ok,
				() => false
			)
		)
			return;
	}
	throw new Error('The dev server did not come back: pnpm exec astro dev logs, in the view');
}

/** Turns a proposal to a variant or off; off also turns off the proposals grown on it. */
function choose(id: string, variant: string | null) {
	const choices: Choices = { ...snap.choices };
	if (variant) choices[id] = variant;
	else {
		const drop = new Set([id]);
		for (let grew = true; grew;) {
			grew = false;
			for (const p of snap.proposals)
				if (!drop.has(p.id) && p.requires.some((r) => drop.has(r))) {
					drop.add(p.id);
					grew = true;
				}
		}
		for (const d of drop) delete choices[d];
	}
	void save({ choices });
}

/** The control that switches a proposal between the original and its variants. */
function segmented(p: Proposal) {
	const current = snap.applied[p.id] ?? null;
	const options: [string | null, string, string][] = [
		[null, 'orig', 'The original'],
		...Object.values(p.variants).map(
			(v) => [v.letter, v.letter.toUpperCase(), v.description] as [string, string, string]
		)
	];
	return el(
		'span',
		{ class: 'seg' },
		...options.map(([value, label, title]) => {
			const button = el('button', { type: 'button', title }, label);
			button.setAttribute('aria-pressed', String(current === value));
			button.addEventListener('click', (event) => {
				event.stopPropagation();
				if (current !== value) choose(p.id, value);
			});
			return button;
		})
	);
}

/** What a proposal's state says in a line: its variant, what it needs, why it is out. */
function status(p: Proposal) {
	const on = snap.applied[p.id];
	const conflict = snap.conflicts.find((c) => c.id === p.id);
	if (conflict)
		return el(
			'span',
			{ class: 'warn' },
			`Not in the view: it changes the same lines as ${conflict.with.join(', ') || 'another proposal'} (${conflict.files.join(', ')}). Needs a resolution: pnpm review resolve ${[...conflict.with.map((w) => `${w}-${snap.applied[w]}`), `${p.id}-${conflict.letter}`].join(' ')}`
		);
	const parts = [on ? `${on.toUpperCase()}: ${p.variants[on].description}` : 'Off: the original'];
	if (p.requires.length) parts.push(`requires ${p.requires.join(', ')}`);
	if (on && !snap.choices[p.id]) parts.push('on because another proposal requires it');
	return el('span', {}, parts.join(' · '));
}

/** Original and proposal: inline word diff for an edit, the two texts in full for a rewrite. */
function diffView(change: Change) {
	const parts = wordDiff(change.before, change.after);
	const kept = parts.filter((p) => p.kind === '=').reduce((n, p) => n + p.text.length, 0);
	const longest = Math.max(change.before.length, change.after.length, 1);
	if (kept / longest < 0.5)
		return el(
			'div',
			{},
			el('div', { class: 'label' }, 'Original'),
			el('div', { class: 'diff' }, el('del', {}, change.before || '(nothing)')),
			el('div', { class: 'label' }, 'Proposal'),
			el('div', { class: 'diff' }, el('ins', {}, change.after || '(nothing)'))
		);
	const box = el('div', { class: 'diff' });
	for (const part of parts) {
		if (part.kind === '=') box.append(part.text);
		else box.append(el(part.kind === '-' ? 'del' : 'ins', {}, part.text));
	}
	return box;
}

function proposalItem(p: Proposal, change: Change | null) {
	const item = el(
		'div',
		{ class: 'item' },
		el(
			'div',
			{ class: 'top' },
			el('span', {}, el('span', { class: 'id' }, p.id), p.title),
			segmented(p)
		),
		el('div', { class: 'why' }, `${p.why}${p.from.length ? ` (${p.from.join(', ')})` : ''}`),
		el('div', { class: 'variant' }, status(p))
	);
	if (change && change.before !== change.after) item.append(diffView(change));
	return item;
}

// The chip a click in it reloaded the page from, to open again on the same element.
interface Reopen {
	page: string;
	path: number[];
	ids: string[];
}
const REOPEN_KEY = 'proposals:reopen';

function mountChip(root: ShadowRoot) {
	const chip = el('div', { class: 'chip' });
	root.append(chip);
	let anchor: Element | null = null;
	let hideTimer = 0;
	// Reopened after a reload, the chip stays until the pointer has been in it and left, Esc,
	// or a click elsewhere: the pointer may not be on it, and would close it at the first move.
	let pinned = false;

	const place = () => {
		if (!anchor) return;
		const rect = anchor.getBoundingClientRect();
		const width = 360;
		const left = Math.min(Math.max(8, rect.right - width), innerWidth - width - 8);
		const below = rect.bottom + 8;
		const top = below + chip.offsetHeight > innerHeight ? rect.top - chip.offsetHeight - 8 : below;
		chip.style.left = `${left}px`;
		chip.style.top = `${Math.max(8, top)}px`;
	};
	const show = (target: Element) => {
		clearTimeout(hideTimer);
		if (anchor === target && chip.classList.contains('open')) return;
		anchor = target;
		chip.replaceChildren(
			...(marks.get(target) ?? []).map((m) => proposalItem(m.proposal, m.change))
		);
		chip.classList.add('open');
		place();
	};
	// One pending close at a time, with time to cross the gap between the element and the chip.
	const hide = () => {
		if (pinned) return;
		clearTimeout(hideTimer);
		hideTimer = window.setTimeout(() => {
			chip.classList.remove('open');
			anchor = null;
		}, 400);
	};

	document.addEventListener('mouseover', (event) => {
		if (document.documentElement.hasAttribute('data-proposals-hide-marks')) return;
		// Inside the chip the event reaches the page retargeted to the overlay's host, which is
		// no mark: it would close the chip under the pointer.
		if (event.composedPath().includes(chip)) return clearTimeout(hideTimer);
		const target = (event.target as Element).closest?.('[data-proposal-mark]');
		if (target) show(target);
		else if (anchor) hide();
	});
	chip.addEventListener('mouseenter', () => clearTimeout(hideTimer));
	chip.addEventListener('mouseleave', () => {
		pinned = false;
		hide();
	});
	const unpin = () => {
		if (!pinned) return;
		pinned = false;
		hide();
	};
	addEventListener('keydown', (event) => event.key === 'Escape' && unpin());
	document.addEventListener('pointerdown', (event) => {
		if (!event.composedPath().includes(chip)) unpin();
	});
	addEventListener('scroll', place, { passive: true, capture: true });
	addEventListener('resize', place);

	// A variant chosen in the chip reloads the page: note where the chip was.
	chip.addEventListener(
		'click',
		(event) => {
			if (!anchor || !(event.target as Element).closest('.seg button')) return;
			const reopen: Reopen = {
				page: location.pathname,
				path: pathOf(anchor, document.body),
				ids: (marks.get(anchor) ?? []).map((m) => m.proposal.id)
			};
			sessionStorage.setItem(REOPEN_KEY, JSON.stringify(reopen));
		},
		{ capture: true }
	);

	/** Opens the chip again where a click in it reloaded the page; true once done or moot. */
	return function reopen(): boolean {
		const saved = sessionStorage.getItem(REOPEN_KEY);
		if (!saved) return true;
		const wanted = JSON.parse(saved) as Reopen;
		if (wanted.page !== location.pathname) return clearReopen();
		const carries = (target: Element) =>
			marks.get(target)?.some((m) => wanted.ids.includes(m.proposal.id)) ?? false;
		const atPath = resolvePath(document.body, wanted.path);
		// The variant may have moved the element: else the first mark of the same proposals.
		const target = carries(atPath) ? atPath : [...marks.keys()].find(carries);
		if (!target) return false;
		clearReopen();
		show(target);
		pinned = true;
		return true;
	};
}

const clearReopen = () => {
	sessionStorage.removeItem(REOPEN_KEY);
	return true;
};

function addMark(target: Element, proposal: Proposal, change: Change | null) {
	const list = marks.get(target) ?? [];
	if (list.some((m) => m.proposal.id === proposal.id)) return;
	list.push({ proposal, change });
	marks.set(target, list);
	found.set(proposal.id, (found.get(proposal.id) ?? 0) + 1);
	target.setAttribute('data-proposal-mark', list.map((m) => m.proposal.id).join(' '));
	// Dotted while every proposal it carries is off: it shows where one can be turned back on.
	target.toggleAttribute(
		'data-proposal-off',
		list.every((m) => !snap.applied[m.proposal.id])
	);
}

// Where each proposal was seen acting, by page, as paths from the body: an off proposal
// changes nothing to compare, so its place comes from the last time it was on.
type Seen = Record<string, Record<string, number[][]>>;
const seenKey = () => `seen:${snap.review}`;
const readSeen = (): Seen => JSON.parse(pref.get(seenKey()) ?? '{}') as Seen;

/** Records where the proposals in the view act on this page. */
function rememberMarks() {
	const seen = readSeen();
	const here = new Map<string, number[][]>();
	for (const [target, list] of marks)
		for (const { proposal } of list)
			if (snap.applied[proposal.id] && target.isConnected)
				here.set(proposal.id, [...(here.get(proposal.id) ?? []), pathOf(target, document.body)]);
	for (const [id, paths] of here) seen[id] = { ...seen[id], [location.pathname]: paths };
	pref.set(seenKey(), JSON.stringify(seen));
}

/** Marks where the proposals that are off acted on this page; true when it found new ones. */
function markOff() {
	let added = false;
	const seen = readSeen();
	for (const p of snap.proposals) {
		if (snap.applied[p.id] || p.scope === 'site') continue;
		for (const path of seen[p.id]?.[location.pathname] ?? []) {
			// Only a full match: inside an island the element appears once it has rendered.
			const target = resolvePath(document.body, path);
			if (pathOf(target, document.body).length !== path.length) continue;
			if (marks.get(target)?.some((m) => m.proposal.id === p.id)) continue;
			addMark(target, p, null);
			added = true;
		}
	}
	return added;
}

/** The repo-relative source files of an element: its own, its ancestors' and its children's. */
function sourcesOf(target: Element | null) {
	const files = new Set<string>();
	const add = (node: Element | null) => {
		const file = node?.getAttribute('data-astro-source-file');
		if (file?.startsWith('@root/')) files.add(file.slice('@root/'.length));
	};
	if (!target) return files;
	for (let node: Element | null = target; node; node = node.parentElement) add(node);
	for (const child of target.querySelectorAll('[data-astro-source-file]')) add(child);
	return files;
}

const isContent = (file: string) => file.startsWith('src/content/');

/**
 * The proposals in the view that changed an element: those that touch one of its source
 * files and those whose lines hold its changed text, else those that touch content (Markdown
 * has no source mark), else all of them.
 */
function blame(source: Element | null, change: Change | null): Proposal[] {
	const applied = snap.proposals.filter((p) => snap.applied[p.id]);
	const variantOf = (p: Proposal) => p.variants[snap.applied[p.id]];
	const sources = sourcesOf(source);
	const bySource = applied.filter((p) => variantOf(p).files.some((f) => sources.has(f)));
	// A text written by one proposal inside markup changed by another is both of theirs.
	const byText = change ? textOwners(applied, change) : [];
	if (bySource.length || byText.length) return [...new Set([...bySource, ...byText])];
	const byContent = applied.filter((p) => variantOf(p).files.some(isContent));
	return byContent.length ? byContent : applied;
}

/**
 * The proposals whose added and removed lines hold most of a changed text's words: content
 * reaches the page close to how it is written, so a text names the proposal it came from.
 */
function textOwners(applied: Proposal[], change: Change): Proposal[] {
	const changed = wordDiff(change.before, change.after)
		.filter((part) => part.kind !== '=')
		.map((part) => part.text)
		.join(' ');
	const words = [...new Set(changed.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [])];
	if (!words.length) return [];
	const score = (p: Proposal) => {
		const lines = p.variants[snap.applied[p.id]].lines.toLowerCase();
		return words.filter((word) => lines.includes(word)).length / words.length;
	};
	const scored = applied.map((p) => ({ p, score: score(p) })).filter((s) => s.score >= 0.5);
	const best = Math.max(0, ...scored.map((s) => s.score));
	return scored.filter((s) => s.score === best).map((s) => s.p);
}

/** Marks what the view changes on this page against the base, and the anchors of styles. */
async function markPage() {
	const applied = snap.proposals.filter((p) => snap.applied[p.id]);
	const [current, base] = await Promise.all([
		api.page(location.pathname),
		applied.length
			? api.page(`/__proposals/base?path=${encodeURIComponent(location.pathname)}`)
			: null
	]);
	served = current;
	if (!base) return;
	for (const change of diffDocuments(current, base)) {
		const target = resolvePath(document.body, change.path);
		const source = resolvePath(current.body, change.path);
		for (const p of blame(source, change)) addMark(target, p, change);
	}
	markAnchors();
}

/** Marks the anchors of the proposals in the view; true when it found new ones. */
function markAnchors() {
	let added = false;
	for (const p of snap.proposals)
		if (p.anchor && snap.applied[p.id])
			for (const target of document.querySelectorAll(p.anchor))
				if (!marks.get(target)?.some((m) => m.proposal.id === p.id)) {
					addMark(target, p, null);
					added = true;
				}
	return added;
}

/** The first element marked for a proposal on this page. */
const firstMark = (p: Proposal) =>
	[...marks].find(([, list]) => list.some((m) => m.proposal.id === p.id))?.[0];

/**
 * Another page where a proposal shows: its `Proposal-Page`, else one where it was seen acting,
 * in this page's language when there is one. Null when none is known.
 */
function pageOf(p: Proposal): string | null {
	const known = [...p.pages, ...Object.keys(readSeen()[p.id] ?? {})].filter(
		(page) => page !== location.pathname
	);
	const lang = `/${location.pathname.split('/')[1]}/`;
	return known.find((page) => page.startsWith(lang)) ?? known[0] ?? null;
}

// A proposal whose name was clicked on another page: this one scrolls to it once marked.
const JUMP_KEY = 'proposals:jump';

/** Scrolls to the proposal clicked on the page before, once it is marked; true once done. */
function jumpPending() {
	const id = sessionStorage.getItem(JUMP_KEY);
	const p = snap.proposals.find((q) => q.id === id);
	const target = p && firstMark(p);
	if (p && !target) return false;
	sessionStorage.removeItem(JUMP_KEY);
	target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
	return true;
}

/** The proposals that are off but touch this page: its source files, or its content folder. */
function touchesPage(p: Proposal) {
	const sources = sourcesOf(served?.body ?? null);
	const segments = location.pathname.split('/').filter(Boolean);
	return Object.values(p.variants).some((v) =>
		v.files.some((f) => {
			if (sources.has(f)) return true;
			const folder = /^src\/content\/[^/]+\/([^/]+)\//.exec(f)?.[1];
			return folder !== undefined && segments.includes(folder);
		})
	);
}

function mountPanel(root: ShadowRoot) {
	const panel = el('div', { class: 'panel' });
	panelRoot = panel;
	// Closed until opened: the marks and their chips are the way in, the panel covers the page.
	if (pref.get('open') !== '1') panel.classList.add('closed');
	root.append(panel);

	const count = el('span', { class: 'count' });
	const head = el(
		'div',
		{ class: 'head', title: 'Alt+Shift+P hides the overlay' },
		el('span', { class: 'title' }, `Review: ${snap.review}`),
		count
	);
	head.addEventListener('click', () => {
		panel.classList.toggle('closed');
		pref.set('open', panel.classList.contains('closed') ? '0' : '1');
	});

	const row = (p: Proposal, jump?: Element) => {
		const page = jump ? null : pageOf(p);
		const why = `${p.why} (${p.from.join(', ')})`;
		const name = el(
			'span',
			{ class: jump || page ? 'name jump' : 'name', title: page ? `${why} · opens ${page}` : why },
			el('span', { class: 'id' }, p.id),
			p.title
		);
		if (jump)
			name.addEventListener('click', () =>
				jump.scrollIntoView({ block: 'center', behavior: 'smooth' })
			);
		else if (page)
			name.addEventListener('click', () => {
				sessionStorage.setItem(JUMP_KEY, p.id);
				location.assign(page);
			});
		return el(
			'div',
			{ class: 'row' },
			name,
			segmented(p),
			el('span', { class: 'meta' }, status(p))
		);
	};

	const site = snap.proposals.filter((p) => p.scope === 'site');
	const elements = snap.proposals.filter((p) => p.scope === 'element');
	const here = elements.filter((p) => found.get(p.id) || (!snap.applied[p.id] && touchesPage(p)));
	const others = elements.filter((p) => !here.includes(p));
	const details = el('details', {}, el('summary', {}, `Other pages (${others.length})`));
	for (const [group, list] of Map.groupBy(others, (p) => p.group))
		details.append(el('h3', {}, group), ...list.map((p) => row(p, firstMark(p))));

	const unattributed = elements.filter(
		(p) => snap.applied[p.id] && !found.get(p.id) && here.includes(p)
	);
	const body = el(
		'div',
		{ class: 'body' },
		el('h3', {}, 'Whole site'),
		...(site.length ? site.map((p) => row(p)) : [el('div', { class: 'empty' }, 'None')]),
		el('h3', {}, 'This page'),
		...(here.length
			? here.map((p) => row(p, firstMark(p)))
			: [el('div', { class: 'empty' }, 'None')]),
		details
	);
	if (unattributed.length)
		console.info(
			'[review] on but no visible change here:',
			unattributed.map((p) => p.id)
		);

	const hideMarks = el(
		'button',
		{ type: 'button', class: 'btn', title: 'Outline what the proposals change' },
		'Marks'
	);
	hideMarks.setAttribute('aria-pressed', String(pref.get('marks') !== '0'));
	hideMarks.addEventListener('click', () => {
		const visible = pref.get('marks') === '0';
		pref.set('marks', visible ? '1' : '0');
		hideMarks.setAttribute('aria-pressed', String(visible));
		document.documentElement.toggleAttribute('data-proposals-hide-marks', !visible);
	});
	const allOn = el('button', { type: 'button', class: 'btn' }, 'All on');
	allOn.addEventListener('click', () =>
		save({
			choices: Object.fromEntries(
				snap.proposals.map((p) => [p.id, snap.choices[p.id] ?? firstVariant(p)])
			)
		})
	);
	const allOff = el('button', { type: 'button', class: 'btn' }, 'All off');
	allOff.addEventListener('click', () => save({ choices: {} }));

	const presets = snap.presets ?? {};
	const select = el('select', { title: 'Saved combinations' });
	select.append(
		el('option', { value: '' }, 'Presets…'),
		...Object.keys(presets).map((name) => el('option', { value: name }, name))
	);
	select.addEventListener('change', () => {
		if (select.value) void save({ choices: presets[select.value] });
	});
	const saveAs = el('button', { type: 'button', class: 'btn' }, 'Save as…');
	saveAs.addEventListener('click', () => {
		const name = prompt('Name of this combination');
		if (name) void save({ presets: { ...presets, [name]: snap.choices } });
	});

	const on = Object.keys(snap.applied).length;
	const out = snap.conflicts.length ? ` · ${snap.conflicts.length} out` : '';
	count.textContent = `${on}/${snap.proposals.length} on · ${here.length} here${out}`;
	panel.append(head, body, el('div', { class: 'foot' }, hideMarks, allOn, allOff, select, saveAs));
}

async function start() {
	snap = await api.state();
	document.head.append(el('style', {}, MARK_CSS));
	if (pref.get('marks') === '0')
		document.documentElement.setAttribute('data-proposals-hide-marks', '');

	const host = el('div');
	host.id = 'proposals-overlay';
	const root = host.attachShadow({ mode: 'open' });
	root.append(el('style', {}, CSS));
	document.body.append(host);
	const reopen = mountChip(root);
	// The element of a reopened chip can sit in an island that renders later: try until then.
	let reopened = false;
	window.setTimeout(() => (reopened ||= clearReopen()), 5000);
	// The same for the proposal clicked on another page: past the wait it is not here.
	let jumped = false;
	window.setTimeout(() => {
		if (!jumped) sessionStorage.removeItem(JUMP_KEY);
		jumped = true;
	}, 5000);

	// Islands render their markup after the page: anchors inside them show up later.
	let scheduled = false;
	new MutationObserver(() => {
		if (scheduled) return;
		scheduled = true;
		window.setTimeout(() => {
			scheduled = false;
			if (markAnchors()) rememberMarks();
			markOff();
			reopened ||= reopen();
			jumped ||= jumpPending();
		}, 300);
	}).observe(document.body, { childList: true, subtree: true });

	await markPage();
	rememberMarks();
	markOff();
	mountPanel(root);
	reopened ||= reopen();
	jumped ||= jumpPending();

	addEventListener('keydown', (event) => {
		if (event.altKey && event.shiftKey && event.code === 'KeyP') {
			host.hidden = !host.hidden;
			document.documentElement.toggleAttribute('data-proposals-hide-marks', host.hidden);
		}
	});
}

start().catch((error: Error) => console.error('[review]', error));
