/**
 * The proposals under review (DECISIONS #50), read by the review overlay. Each one names where
 * its change lives in the code by its id: `chosen('p23')` in a page or component, a content
 * file `<lang>.p23.md`, a style under `:root[data-proposals~='p23']`. Accepting one keeps
 * the variant and drops the id everywhere, dropping one deletes them: then its entry goes too.
 */

/** A change under review. */
export interface Proposal {
	/** `p` and a number, the same in the code that carries it. */
	id: string;
	/** What changes, in a few words. */
	title: string;
	/** The area of the site, to group the list. */
	group: string;
	/** The problem it solves, as the review found it. */
	why: string;
	/** Who found it in the review. */
	from: string[];
	/**
	 * `element`: a change in a place of a page, marked next to it. `site`: a change of the whole
	 * site (focus, motion, shortcuts), in the overlay's corner panel.
	 */
	scope: 'element' | 'site';
	/** The variants, by letter, with what each does: `a` at least. */
	variants: Record<string, string>;
	/**
	 * Where a change the markup does not show is (a style, a behavior): a CSS selector the
	 * overlay marks. Without it the overlay finds the change by comparing two renders.
	 */
	anchor?: string;
}

/** The proposals under review. */
export const proposals: Proposal[] = [
	{
		id: 'p7',
		title: 'The email opens the mail app',
		group: 'Home',
		why: 'A tap on the address only copies it: on a phone a visitor expects the mail app.',
		from: ['recruiter', 'business owner'],
		scope: 'element',
		variants: { a: 'The address is a mailto link, the copy moves to an icon next to it' }
	},
	{
		id: 'p19',
		title: 'The agent composer is opaque',
		group: 'Agent',
		why: 'The text under the composer reads through its glass: the showcase page looks broken.',
		from: ['recruiter', 'business owner', 'designer'],
		scope: 'element',
		variants: {
			a: 'A solid surface behind the composer',
			b: 'A stronger blur and a denser veil, the glass kept'
		},
		anchor: '[data-agent-composer]'
	},
	{
		id: 'p23',
		title: 'Relay: the "why" box gives the reason',
		group: 'Projects',
		why: 'The box repeats the subtitle (state from hooks) instead of saying why Relay exists.',
		from: ['CTO', 'developer'],
		scope: 'element',
		variants: { a: 'The problem it removes: going tab by tab to see which agent waits' }
	},
	{
		id: 'p57',
		title: 'A thicker focus ring',
		group: 'Accessibility',
		why: 'The 1.5px ring is visible but thin for a low-vision keyboard user (WCAG 2.4.13).',
		from: ['accessibility'],
		scope: 'site',
		variants: { a: '2px ring, 3px offset' }
	}
];
