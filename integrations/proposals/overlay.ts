/**
 * The review overlay of the proposals (DECISIONS #50), injected in every page of `pnpm dev`.
 * It marks the elements a proposal changes, with its controls on hover, and keeps the
 * proposals of the whole site in a panel at the bottom right. Choices are saved by the dev
 * server in `.proposals.json`, so they hold on every page and across restarts.
 */
import { proposals, type Proposal } from '../../src/proposals';
import type { Choices, ProposalState } from '../../src/lib/proposals';
import { diffDocuments, resolvePath, wordDiff, type Change } from './diff';

interface Mark {
	proposal: Proposal;
	/** The text change it shows, when the markup has one. */
	change: Change | null;
}

const byId = new Map(proposals.map((p) => [p.id, p]));
const marks = new Map<Element, Mark[]>();
// How many elements each proposal marks on this page: above zero, it is "on this page".
const found = new Map<string, number>();

// Per-viewer conveniences only: the choices live on the server.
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

const api = {
	state: async (): Promise<ProposalState> => (await fetch('/__proposals/state')).json(),
	save: async (next: Partial<ProposalState>) => {
		const response = await fetch('/__proposals/state', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(next)
		});
		if (!response.ok) throw new Error(`/__proposals/state: ${response.status}`);
	},
	render: async (id: string, variant: string | null) => {
		const params = new URLSearchParams({ path: location.pathname, id, variant: variant ?? '' });
		const response = await fetch(`/__proposals/render?${params}`);
		if (!response.ok) throw new Error(`/__proposals/render: ${response.status}`);
		return new DOMParser().parseFromString(await response.text(), 'text/html');
	}
};

const firstVariant = (p: Proposal) => Object.keys(p.variants)[0];

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace; }
.panel, .chip { position: fixed; z-index: 2147483646; color: #e7e5e4; background: #1c1917;
	border: 1px solid #44403c; border-radius: 8px; box-shadow: 0 12px 32px rgb(0 0 0 / 0.35); }
.panel { right: 16px; bottom: 16px; width: 360px; max-height: min(70vh, 640px); display: flex;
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
.count { color: #a8a29e; }
.chip { width: 340px; padding: 10px; display: none; }
.chip.open { display: block; }
.chip .item + .item { margin-top: 10px; padding-top: 10px; border-top: 1px solid #44403c; }
.chip .top { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
.label { margin-top: 6px; color: #a8a29e; font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; }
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
[data-proposal-mark][data-proposal-off] { outline-color: #a8a29e !important; }
[data-proposal-mark]:hover { outline-style: solid !important; }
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

let state: ProposalState = { choices: {} };

async function choose(id: string, variant: string | null) {
	const choices: Choices = { ...state.choices };
	if (variant) choices[id] = variant;
	else delete choices[id];
	await api.save({ choices });
	location.reload();
}

/** The control that switches a proposal between its original and its variants. */
function segmented(p: Proposal) {
	const current = state.choices[p.id] ?? null;
	const options: [string | null, string, string][] = [
		[null, 'orig', 'The original'],
		...Object.entries(p.variants).map(
			([letter, what]) => [letter, letter.toUpperCase(), what] as [string, string, string]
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
				if (current !== value) void choose(p.id, value);
			});
			return button;
		})
	);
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
	const on = state.choices[p.id];
	const item = el(
		'div',
		{ class: 'item' },
		el(
			'div',
			{ class: 'top' },
			el('span', {}, el('span', { class: 'id' }, p.id), p.title),
			segmented(p)
		),
		el('div', { class: 'why' }, `${p.why} (${p.from.join(', ')})`),
		el('div', { class: 'variant' }, on ? `${on.toUpperCase()}: ${p.variants[on]}` : 'Original')
	);
	if (change && change.before !== change.after) item.append(diffView(change));
	return item;
}

function mountChip(root: ShadowRoot) {
	const chip = el('div', { class: 'chip' });
	root.append(chip);
	let anchor: Element | null = null;
	let hideTimer = 0;

	const place = () => {
		if (!anchor) return;
		const rect = anchor.getBoundingClientRect();
		const width = 340;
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
	const hide = () => {
		hideTimer = window.setTimeout(() => {
			chip.classList.remove('open');
			anchor = null;
		}, 250);
	};

	document.addEventListener('mouseover', (event) => {
		if (document.documentElement.hasAttribute('data-proposals-hide-marks')) return;
		const target = (event.target as Element).closest?.('[data-proposal-mark]');
		if (target) show(target);
		else if (anchor) hide();
	});
	chip.addEventListener('mouseenter', () => clearTimeout(hideTimer));
	chip.addEventListener('mouseleave', hide);
	addEventListener('scroll', place, { passive: true, capture: true });
	addEventListener('resize', place);
}

function addMark(target: Element, proposal: Proposal, change: Change | null) {
	const list = marks.get(target) ?? [];
	if (list.some((m) => m.proposal.id === proposal.id)) return;
	list.push({ proposal, change });
	marks.set(target, list);
	found.set(proposal.id, (found.get(proposal.id) ?? 0) + 1);
	target.setAttribute('data-proposal-mark', list.map((m) => m.proposal.id).join(' '));
	// Grey when every proposal on it shows its original.
	if (list.every((m) => !state.choices[m.proposal.id]))
		target.setAttribute('data-proposal-off', '');
	else target.removeAttribute('data-proposal-off');
}

/** Marks what the proposals the page asked change, comparing renders with and without each. */
async function markRenders(used: string[]) {
	// The page as the server renders it now: the live DOM has the scripts' changes on top.
	let current: Document | null = null;
	for (const id of used) {
		const p = byId.get(id);
		if (!p || p.scope !== 'element') continue;
		current ??= await api.render(p.id, state.choices[p.id] ?? null);
		const other = await api.render(p.id, state.choices[p.id] ? null : firstVariant(p));
		for (const change of diffDocuments(current, other)) {
			// The chip reads original then proposal: with the proposal off, the page is the original.
			const oriented = state.choices[p.id]
				? change
				: { ...change, before: change.after, after: change.before };
			addMark(resolvePath(document.body, change.path), p, oriented);
		}
	}
}

/** Marks the anchors of the proposals the markup does not show; true when it found new ones. */
function markAnchors() {
	let added = false;
	for (const p of proposals)
		if (p.anchor && p.scope === 'element')
			for (const target of document.querySelectorAll(p.anchor))
				if (!marks.get(target)?.some((m) => m.proposal.id === p.id)) {
					addMark(target, p, null);
					added = true;
				}
	return added;
}

function mountPanel(root: ShadowRoot) {
	const panel = el('div', { class: 'panel' });
	if (pref.get('open') === '0') panel.classList.add('closed');
	root.append(panel);

	const onCount = Object.keys(state.choices).length;
	const count = el('span', { class: 'count' });
	const head = el(
		'div',
		{ class: 'head', title: 'Alt+Shift+P hides the overlay' },
		el('span', { class: 'title' }, 'Proposals'),
		count
	);
	head.addEventListener('click', () => {
		panel.classList.toggle('closed');
		pref.set('open', panel.classList.contains('closed') ? '0' : '1');
	});

	const row = (p: Proposal, jump?: Element) => {
		const name = el(
			'span',
			{ class: jump ? 'name jump' : 'name', title: `${p.why} (${p.from.join(', ')})` },
			el('span', { class: 'id' }, p.id),
			p.title
		);
		if (jump)
			name.addEventListener('click', () =>
				jump.scrollIntoView({ block: 'center', behavior: 'smooth' })
			);
		const on = state.choices[p.id];
		return el(
			'div',
			{ class: 'row' },
			name,
			segmented(p),
			el('span', { class: 'meta' }, on ? `${on.toUpperCase()}: ${p.variants[on]}` : p.group)
		);
	};

	const site = proposals.filter((p) => p.scope === 'site');
	const here = el('div', {}, el('div', { class: 'empty' }, 'Comparing renders…'));
	const elsewhere = el('div');
	const body = el(
		'div',
		{ class: 'body' },
		el('h3', {}, 'Whole site'),
		...(site.length ? site.map((p) => row(p)) : [el('div', { class: 'empty' }, 'None')]),
		el('h3', {}, 'This page'),
		here,
		elsewhere
	);

	const hideMarks = el('button', { type: 'button', class: 'btn' }, 'Marks');
	hideMarks.setAttribute('aria-pressed', String(pref.get('marks') !== '0'));
	hideMarks.addEventListener('click', () => {
		const visible = pref.get('marks') === '0';
		pref.set('marks', visible ? '1' : '0');
		hideMarks.setAttribute('aria-pressed', String(visible));
		document.documentElement.toggleAttribute('data-proposals-hide-marks', !visible);
	});
	const allOn = el('button', { type: 'button', class: 'btn' }, 'All on');
	allOn.addEventListener('click', async () => {
		await api.save({
			choices: Object.fromEntries(
				proposals.map((p) => [p.id, state.choices[p.id] ?? firstVariant(p)])
			)
		});
		location.reload();
	});
	const allOff = el('button', { type: 'button', class: 'btn' }, 'All off');
	allOff.addEventListener('click', async () => {
		await api.save({ choices: {} });
		location.reload();
	});

	const presets = state.presets ?? {};
	const select = el('select', { title: 'Saved combinations' });
	select.append(
		el('option', { value: '' }, 'Presets…'),
		...Object.keys(presets).map((name) => el('option', { value: name }, name))
	);
	select.addEventListener('change', async () => {
		if (!select.value) return;
		await api.save({ choices: presets[select.value] });
		location.reload();
	});
	const save = el('button', { type: 'button', class: 'btn' }, 'Save as…');
	save.addEventListener('click', async () => {
		const name = prompt('Name of this combination');
		if (!name) return;
		await api.save({ presets: { ...presets, [name]: state.choices } });
		location.reload();
	});

	panel.append(head, body, el('div', { class: 'foot' }, hideMarks, allOn, allOff, select, save));

	/** Splits the element proposals between this page (those with a mark) and the others. */
	const refresh = (final: boolean) => {
		const onPage = proposals.filter((p) => p.scope === 'element' && found.get(p.id));
		const others = proposals.filter((p) => p.scope === 'element' && !found.get(p.id));
		const firstMark = (p: Proposal) =>
			[...marks].find(([, list]) => list.some((m) => m.proposal.id === p.id))?.[0];
		here.replaceChildren(
			...onPage.map((p) => row(p, firstMark(p))),
			...(onPage.length
				? []
				: [el('div', { class: 'empty' }, final ? 'None' : 'Comparing renders…')])
		);
		const details = el('details', {}, el('summary', {}, `Other pages (${others.length})`));
		for (const [group, list] of Map.groupBy(others, (p) => p.group))
			details.append(el('h3', {}, group), ...list.map((p) => row(p)));
		elsewhere.replaceChildren(details);
		count.textContent = `${onCount}/${proposals.length} on · ${onPage.length} here`;
	};
	refresh(false);
	return { refresh };
}

async function start() {
	state = await api.state();
	document.head.append(el('style', {}, MARK_CSS));
	if (pref.get('marks') === '0')
		document.documentElement.setAttribute('data-proposals-hide-marks', '');

	const host = el('div');
	host.id = 'proposals-overlay';
	const root = host.attachShadow({ mode: 'open' });
	root.append(el('style', {}, CSS));
	document.body.append(host);

	const used = JSON.parse(
		document.getElementById('proposals-used')?.textContent ?? '[]'
	) as string[];
	for (const id of used)
		if (!byId.has(id)) console.warn(`[proposals] ${id} is in the code but not in src/proposals.ts`);

	const panel = mountPanel(root);
	mountChip(root);
	// Islands render their markup after the page: their anchors show up later. Throttled, not
	// debounced: some pages change the DOM without pause (status, timers).
	let scheduled = false;
	new MutationObserver(() => {
		if (scheduled) return;
		scheduled = true;
		window.setTimeout(() => {
			scheduled = false;
			if (markAnchors()) panel.refresh(true);
		}, 300);
	}).observe(document.body, { childList: true, subtree: true });
	markAnchors();
	await markRenders(used);
	markAnchors();
	panel.refresh(true);

	addEventListener('keydown', (event) => {
		if (event.altKey && event.shiftKey && event.code === 'KeyP') {
			host.hidden = !host.hidden;
			document.documentElement.toggleAttribute('data-proposals-hide-marks', host.hidden);
		}
	});
}

start().catch((error: Error) => console.error('[proposals]', error));
