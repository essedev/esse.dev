/**
 * The comparison of two renders of the same page, for the review overlay (DECISIONS #50): it
 * finds the elements of the current render that differ from the other, matching children by
 * tag with a longest common subsequence, as a text diff matches lines.
 */

/** An element of the current render that differs from the other render. */
export interface Change {
	/** The element's place: indexes among element children, from `<body>`. */
	path: number[];
	/** Its text in the other render, empty when it is not there. */
	before: string;
	/** Its text in the current render. */
	after: string;
}

// Not content: they change between renders, or nobody sees them.
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'LINK', 'META']);
// Attributes that differ between two renders of the same markup: island ids and props, and
// the dev server's source locations, which move with every line added above them.
const NOISY = new Set([
	'uid',
	'props',
	'opts',
	'ssr',
	'client',
	'before-hydration-url',
	'data-astro-source-file',
	'data-astro-source-loc'
]);
// The smallest elements worth a mark: an inline change marks the block that holds it.
const INLINE = new Set(['SPAN', 'EM', 'STRONG', 'B', 'I', 'CODE', 'SMALL', 'BR', 'WBR', 'SVG']);

const isText = (n: Node) => n.nodeType === Node.TEXT_NODE;
const norm = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();

const children = (el: Element) =>
	[...el.childNodes].filter((n) =>
		isText(n) ? norm(n.textContent) !== '' : n instanceof Element && !SKIP.has(n.tagName)
	);

const signature = (n: Node) =>
	isText(n) ? '#text' : `${(n as Element).tagName}#${(n as Element).id}`;

const attributes = (el: Element) =>
	[...el.attributes]
		.filter((a) => !NOISY.has(a.name))
		.map((a) => `${a.name}=${a.value}`)
		.sort()
		.join('\n');

/** The pairs of matching indexes of two lists, by longest common subsequence. */
export function lcsPairs<T>(a: T[], b: T[], same: (x: T, y: T) => boolean): [number, number][] {
	const rows = a.length + 1;
	const cols = b.length + 1;
	const table = new Uint32Array(rows * cols);
	for (let i = a.length - 1; i >= 0; i--)
		for (let j = b.length - 1; j >= 0; j--)
			table[i * cols + j] = same(a[i], b[j])
				? table[(i + 1) * cols + j + 1] + 1
				: Math.max(table[(i + 1) * cols + j], table[i * cols + j + 1]);
	const pairs: [number, number][] = [];
	for (let i = 0, j = 0; i < a.length && j < b.length;) {
		if (same(a[i], b[j])) pairs.push([i++, j++]);
		else if (table[(i + 1) * cols + j] >= table[i * cols + j + 1]) i++;
		else j++;
	}
	return pairs;
}

/** The child indexes that lead from a body to an element. */
export function pathOf(el: Element, body: Element): number[] {
	const path: number[] = [];
	for (let node = el; node !== body && node.parentElement; node = node.parentElement)
		path.unshift([...node.parentElement.children].indexOf(node));
	return path;
}

const block = (el: Element) => {
	let node = el;
	while (INLINE.has(node.tagName.toUpperCase()) && node.parentElement) node = node.parentElement;
	return node;
};

/** The elements of `current` that differ from `other`, outermost only. */
export function diffDocuments(current: Document, other: Document): Change[] {
	const marked = new Map<Element, Element | null>();
	const mark = (el: Element, counterpart: Element | null) => {
		const target = block(el);
		if (!marked.has(target)) marked.set(target, target === el ? counterpart : null);
	};

	const walk = (cur: Element, oth: Element) => {
		const a = children(cur);
		const b = children(oth);
		const pairs = lcsPairs(a, b, (x, y) => signature(x) === signature(y));
		const matchedA = new Set(pairs.map(([i]) => i));
		// Something is gone from the current render: its parent changed.
		if (pairs.length < b.length) mark(cur, oth);
		a.forEach((node, i) => {
			if (!matchedA.has(i)) mark(isText(node) ? cur : (node as Element), null);
		});
		for (const [i, j] of pairs) {
			const x = a[i];
			const y = b[j];
			if (isText(x)) {
				if (norm(x.textContent) !== norm(y.textContent)) mark(cur, oth);
			} else if (attributes(x as Element) !== attributes(y as Element)) {
				mark(x as Element, y as Element);
			} else {
				walk(x as Element, y as Element);
			}
		}
	};
	walk(current.body, other.body);

	// Outermost only: a mark inside a marked element adds nothing.
	const elements = [...marked.keys()];
	return elements
		.filter((el) => !elements.some((other) => other !== el && other.contains(el)))
		.map((el) => ({
			path: pathOf(el, current.body),
			before: norm(marked.get(el)?.textContent ?? ''),
			after: norm(el.textContent)
		}));
}

/** The element at a path in a live document, or the deepest ancestor that is still there. */
export function resolvePath(body: Element, path: number[]): Element {
	let node: Element = body;
	for (const index of path) {
		const next = node.children[index];
		if (!next) break;
		node = next;
	}
	return node;
}

/** A word diff of two texts: runs of kept, removed and added words. */
export function wordDiff(before: string, after: string): { kind: '=' | '-' | '+'; text: string }[] {
	const a = before.split(/(\s+)/).filter(Boolean);
	const b = after.split(/(\s+)/).filter(Boolean);
	const pairs = lcsPairs(a, b, (x, y) => x === y);
	const out: { kind: '=' | '-' | '+'; text: string }[] = [];
	const push = (kind: '=' | '-' | '+', text: string) => {
		const last = out.at(-1);
		if (last?.kind === kind) last.text += text;
		else out.push({ kind, text });
	};
	let i = 0;
	let j = 0;
	for (const [pi, pj] of [...pairs, [a.length, b.length] as [number, number]]) {
		while (i < pi) push('-', a[i++]);
		while (j < pj) push('+', b[j++]);
		if (i < a.length && j < b.length) {
			push('=', a[i++]);
			j++;
		}
	}
	return out;
}
