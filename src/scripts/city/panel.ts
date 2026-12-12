/**
 * The city's tuning panel: sliders on the live tuning, the glass over the city and the feature
 * switches, to try a look on the page before it becomes a default. Dev only: `index.ts`
 * imports it behind `import.meta.env.DEV`, so a build has neither this file nor its styles.
 *
 * The key `c` opens and closes it (the site's own keys are j, k, h, l, / and Esc). What is
 * changed stays in localStorage, on this browser; the line at the bottom is the values as
 * text, to copy into `settings.ts` and `global.css` once they are right.
 */
import './panel.css';
import { FLAGS, flagOn, setFlag, type FlagId } from './flags';
import { PALETTES, type PaletteName } from './palettes';
import { DEFAULTS, setTuning, tuning, type Tuning } from './settings';

const KEY = 'city-panel';

/** The glass over the city: two custom properties of global.css, set here on <html>. */
const GLASS = [
	{ id: 'veil', label: 'Panel veil', css: '--city-veil', unit: '%', min: 0, max: 100, step: 1 },
	{ id: 'blur', label: 'Glass blur', css: '--city-blur', unit: 'px', min: 0, max: 48, step: 1 }
] as const;

const SLIDERS: { id: keyof Tuning; label: string; min: number; max: number; step: number }[] = [
	{ id: 'speed', label: 'Speed', min: 0, max: 2, step: 0.05 },
	{ id: 'bloom', label: 'Halo', min: 0, max: 2, step: 0.05 },
	{ id: 'fog', label: 'Fog', min: 0, max: 2.5, step: 0.05 },
	{ id: 'rain', label: 'Rain', min: 0, max: 1, step: 0.05 },
	{ id: 'exposure', label: 'Exposure', min: 0.4, max: 2.4, step: 0.05 }
];

interface Saved {
	tuning?: Partial<Tuning>;
	glass?: Partial<Record<(typeof GLASS)[number]['id'], number>>;
	flags?: FlagId[];
	open?: boolean;
}

const root = document.documentElement;

function load(): Saved {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
		return saved && typeof saved === 'object' ? (saved as Saved) : {};
	} catch {
		return {};
	}
}

function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className = '',
	children: (Node | string)[] = []
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	if (className) node.className = className;
	node.append(...children);
	return node;
}

/** Builds the panel, brings back the saved values and listens for its key. */
export function mountPanel() {
	const saved = load();
	// The stylesheet's values, read before any saved one goes over them.
	const style = getComputedStyle(root);
	const glassDefault = Object.fromEntries(
		GLASS.map((g) => [g.id, parseFloat(style.getPropertyValue(g.css)) || 0])
	) as Record<(typeof GLASS)[number]['id'], number>;
	const glass = { ...glassDefault };

	const refreshers: (() => void)[] = [];
	const values = el('output', 'city-panel-values');

	function applyGlass() {
		for (const g of GLASS) {
			if (glass[g.id] === glassDefault[g.id]) root.style.removeProperty(g.css);
			else root.style.setProperty(g.css, glass[g.id] + g.unit);
		}
	}

	function line() {
		const flags = FLAGS.filter((f) => flagOn(f.id)).map((f) => f.id);
		return [
			...SLIDERS.map((s) => `${s.id} ${tuning[s.id]}`),
			`palette ${tuning.palette}`,
			...GLASS.map((g) => `${g.id} ${glass[g.id]}${g.unit}`),
			`flags ${flags.join(',') || 'none'}`
		].join(' · ');
	}

	function changed() {
		applyGlass();
		values.textContent = line();
		const next: Saved = {
			tuning: { ...tuning },
			glass: { ...glass },
			flags: FLAGS.filter((f) => flagOn(f.id)).map((f) => f.id),
			open: !panel.hidden
		};
		try {
			localStorage.setItem(KEY, JSON.stringify(next));
		} catch {
			// No storage: the values hold until the next page.
		}
	}

	function slider(
		label: string,
		range: { min: number; max: number; step: number },
		unit: string,
		get: () => number,
		set: (value: number) => void
	) {
		const input = Object.assign(el('input'), { type: 'range' });
		input.min = String(range.min);
		input.max = String(range.max);
		input.step = String(range.step);
		const out = el('span', 'city-panel-value');
		const refresh = () => {
			input.value = String(get());
			out.textContent = get() + unit;
		};
		input.addEventListener('input', () => {
			set(Number(input.value));
			out.textContent = input.value + unit;
			changed();
		});
		refreshers.push(refresh);
		return el('label', 'city-panel-row', [el('span', '', [label]), input, out]);
	}

	function check(label: string, get: () => boolean, set: (value: boolean) => void, hint = '') {
		const input = Object.assign(el('input'), { type: 'checkbox' });
		input.addEventListener('change', () => {
			set(input.checked);
			changed();
		});
		refreshers.push(() => (input.checked = get()));
		const text = el('span', '', [label]);
		if (hint) text.append(el('small', '', [hint]));
		return el('label', 'city-panel-check', [input, text]);
	}

	const palette = el(
		'select',
		'',
		Object.keys(PALETTES).map((name) => Object.assign(el('option', '', [name]), { value: name }))
	);
	palette.addEventListener('change', () => {
		setTuning({ palette: palette.value as PaletteName });
		changed();
	});
	refreshers.push(() => (palette.value = tuning.palette));

	const copy = Object.assign(el('button', '', ['Copy values']), { type: 'button' });
	copy.addEventListener('click', () => {
		navigator.clipboard?.writeText(line()).then(
			() => (copy.textContent = 'Copied'),
			() => (copy.textContent = 'Not copied')
		);
		window.setTimeout(() => (copy.textContent = 'Copy values'), 1200);
	});
	const reset = Object.assign(el('button', '', ['Reset']), { type: 'button' });
	reset.addEventListener('click', () => {
		Object.assign(glass, glassDefault);
		for (const f of FLAGS) setFlag(f.id, false);
		setTuning({ ...DEFAULTS });
		for (const refresh of refreshers) refresh();
		changed();
	});

	const panel = el('aside', 'city-panel', [
		el('header', '', [el('strong', '', ['City tuning']), el('kbd', '', ['c'])]),
		check(
			'City',
			() => tuning.on,
			(on) => setTuning({ on })
		),
		// Not saved: a reload always brings the site back.
		check(
			'Hide the site',
			() => root.hasAttribute('data-city-solo'),
			(on) => root.toggleAttribute('data-city-solo', on),
			'to look at the city alone'
		),
		...GLASS.map((g) =>
			slider(
				g.label,
				g,
				g.unit,
				() => glass[g.id],
				(value) => (glass[g.id] = value)
			)
		),
		...SLIDERS.map((s) =>
			slider(
				s.label,
				s,
				'',
				() => tuning[s.id] as number,
				(value) => setTuning({ [s.id]: value })
			)
		),
		el('label', 'city-panel-row', [el('span', '', ['Palette']), palette]),
		el('fieldset', '', [
			el('legend', '', ['Features']),
			...FLAGS.map((f) =>
				check(
					f.label,
					() => flagOn(f.id),
					(on) => setFlag(f.id, on),
					f.module
				)
			)
		]),
		values,
		el('footer', '', [copy, reset])
	]);
	panel.dataset.cityPanel = '';

	// The saved values, over the defaults. A value saved for a key that no longer exists, or a
	// palette since renamed, is dropped.
	const known = Object.keys(DEFAULTS);
	const kept = Object.fromEntries(
		Object.entries(saved.tuning ?? {}).filter(
			([key, value]) => known.includes(key) && typeof value === typeof DEFAULTS[key as keyof Tuning]
		)
	) as Partial<Tuning>;
	if (kept.palette && !(kept.palette in PALETTES)) delete kept.palette;
	setTuning(kept);
	for (const g of GLASS) {
		const value = saved.glass?.[g.id];
		if (typeof value === 'number') glass[g.id] = value;
	}
	for (const f of FLAGS) setFlag(f.id, saved.flags?.includes(f.id) ?? false);
	panel.hidden = !saved.open;
	for (const refresh of refreshers) refresh();
	applyGlass();
	values.textContent = line();
	document.body.append(panel);

	document.addEventListener('keydown', (event) => {
		if (event.key !== 'c' || event.metaKey || event.ctrlKey || event.altKey) return;
		const target = event.target;
		if (
			target instanceof HTMLElement &&
			(target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) &&
			!panel.contains(target)
		)
			return;
		panel.hidden = !panel.hidden;
		changed();
	});
}
