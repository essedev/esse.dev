import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { tagIds } from './lib/config';

// Every project and article is a folder: `meta.json` holds the fields shared across
// languages, `<lang>.md` the text in that language (frontmatter + Markdown body). The two
// halves are separate collections and are joined in `src/lib/content.ts`.

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'data in formato YYYY-MM-DD');

// The id of a meta is the folder name; that of a text is `<folder>/<language>`.
const folderId = ({ entry }: { entry: string }) => entry.split('/')[0];
const textId = ({ entry }: { entry: string }) => entry.replace(/\.mdx?$/, '');

export const projectStatus = z.enum(['in-progress', 'maintained', 'completed', 'idea', 'archived']);

/** The icons a generated cover can use: a closed set, so each one is a static import. */
export const coverIcon = z.enum([
	'box',
	'plug',
	'brain',
	'server',
	'radio',
	'terminal',
	'database'
]);

const projects = defineCollection({
	loader: glob({ pattern: '*/meta.json', base: './src/content/projects', generateId: folderId }),
	schema: ({ image }) =>
		z.object({
			status: projectStatus,
			published: z.boolean(),
			created: isoDate,
			updated: isoDate,
			/**
			 * What a visitor filters by, from the closed vocabulary of `src/config/tags.json`:
			 * what kind of project it is first, the language last. The list row shows the first three.
			 */
			tags: z
				.array(z.enum(tagIds))
				.min(1)
				.max(4)
				.refine((t) => new Set(t).size === t.length, 'repeated tag'),
			/** The technologies it is built with, shown on its page and read by the agent. */
			stack: z.array(z.string().min(1)).default([]),
			/** Public code: the repo. Without it the project is private. */
			repo: z.url().optional(),
			/**
			 * The private repo whose commits the Now page counts (`owner/repo`): read at build with
			 * its own token, dates and counts only, never shown as a link.
			 */
			activityRepo: z
				.string()
				.regex(/^[\w.-]+\/[\w.-]+$/)
				.optional(),
			/** The project online, if it exists. */
			site: z.url().optional(),
			license: z.string().optional(),
			/** Install command to copy, if the project is installable. */
			install: z.string().optional(),
			/** The project's own logo, a file in its folder: content, not a UI icon. */
			logo: image().optional(),
			/** The logo on the light theme (`logo-light.svg`, from scripts/render-logo.ts). */
			logoLight: image().optional(),
			/**
			 * The image the page opens with, a screenshot or a designed mockup, cropped to 21:9
			 * (16:9 on mobile) around `focus`. Without it the cover is generated from `icon`.
			 */
			cover: z
				.object({
					src: image(),
					/** The cover on the light theme, for a designed one (scripts/render-cover.ts). */
					srcLight: image().optional(),
					focus: z.enum(['top', 'center', 'bottom']).default('center')
				})
				.optional(),
			/** The Lucide icon of the generated cover and of the list row, when there is no logo. */
			icon: coverIcon.optional()
		})
});

/**
 * The slugs a text had before a rename: its old URLs redirect to the current one with a 301.
 * A slug that ever went live stays here, or its ranking and links end on a 404.
 */
const formerSlugs = z.array(z.string().min(1)).optional();

const projectTexts = defineCollection({
	loader: glob({ pattern: '*/*.md', base: './src/content/projects', generateId: textId }),
	schema: z.object({
		slug: z.string().min(1),
		formerSlugs,
		title: z.string().min(1),
		excerpt: z.string().min(1),
		/** The interesting technical decision, for showcase projects. */
		why: z.string().min(1).optional(),
		/** What I am doing on it right now, one line for the Now page; in every language or none. */
		now: z.string().min(1).optional(),
		/**
		 * The earlier iterations of the idea, oldest first: abandoned ones too, for
		 * transparency (docs/features/progetti.md). Name and year are the same in every
		 * language, the note is translated; `src/lib/content.ts` checks it.
		 */
		previously: z
			.array(
				z.object({
					name: z.string().min(1),
					year: z.number().int().min(2015).max(2100),
					note: z.string().min(1)
				})
			)
			.optional()
	})
});

const articles = defineCollection({
	loader: glob({ pattern: '*/meta.json', base: './src/content/articles', generateId: folderId }),
	schema: z.object({
		published: z.boolean(),
		date: isoDate,
		updated: isoDate
	})
});

// Only articles can be MDX: their components are charts and diagrams (DECISIONS #45).
const articleTexts = defineCollection({
	loader: glob({ pattern: '*/*.{md,mdx}', base: './src/content/articles', generateId: textId }),
	schema: z.object({
		slug: z.string().min(1),
		formerSlugs,
		title: z.string().min(1),
		excerpt: z.string().min(1),
		description: z.string().min(1),
		tags: z.array(z.string().min(1))
	})
});

// Method: the principles, one per folder, in the order of `order`.
const method = defineCollection({
	loader: glob({ pattern: '*/meta.json', base: './src/content/method', generateId: folderId }),
	schema: z.object({ order: z.number().int().positive() })
});

const methodTexts = defineCollection({
	loader: glob({ pattern: '*/*.md', base: './src/content/method', generateId: textId }),
	schema: z.object({
		slug: z.string().min(1),
		formerSlugs,
		title: z.string().min(1),
		summary: z.string().min(1),
		/**
		 * A line from the note, shown on the home; in every language or in none. `*...*` marks
		 * an optional part in the accent.
		 */
		quote: z
			.string()
			.regex(/^[^*]+(\*[^*]+\*[^*]*)?$/, 'al massimo una parte tra *...*')
			.optional(),
		/**
		 * Where the principle shows, on the method page: a published project, a page of the
		 * site or a public URL (with its `title`), each with a one-line note. The same targets
		 * in every language.
		 */
		proofs: z
			.array(
				z
					.object({
						project: z.string().min(1).optional(),
						page: z.enum(['agent', 'changelog']).optional(),
						url: z.url().optional(),
						title: z.string().min(1).optional(),
						note: z.string().min(1)
					})
					.refine(
						(p) => [p.project, p.page, p.url].filter(Boolean).length === 1 && (!p.url || !!p.title),
						'una prova punta a un progetto, a una pagina o a un url con title'
					)
			)
			.max(3)
			.default([])
	})
});

// Now: dated entries about what I am doing, each tied to a project.
const now = defineCollection({
	loader: glob({ pattern: '*/meta.json', base: './src/content/now', generateId: folderId }),
	schema: z.object({
		date: isoDate,
		/** The project the note is mostly about, for the agent's index. */
		project: z.string().min(1).optional()
	})
});

const nowTexts = defineCollection({
	loader: glob({ pattern: '*/*.md', base: './src/content/now', generateId: textId }),
	schema: z.object({ title: z.string().min(1) })
});

// Changelog: what changed on the site for a visitor, one entry per release, written by hand
// (DECISIONS #35). The commits and docs/CYCLES.md are the technical record.
const changelog = defineCollection({
	loader: glob({ pattern: '*/meta.json', base: './src/content/changelog', generateId: folderId }),
	schema: z.object({
		date: isoDate,
		/** The part of the site the change is about, shown as a label. */
		area: z.enum(['site', 'agent', 'projects', 'writing'])
	})
});

const changelogTexts = defineCollection({
	loader: glob({ pattern: '*/*.md', base: './src/content/changelog', generateId: textId }),
	schema: z.object({ title: z.string().min(1) })
});

// Home pages: one file per language, the id is the language code.
const langId = ({ entry }: { entry: string }) => entry.replace(/\.md$/, '');

// The home's text lives in the frontmatter: the headline and the introduction are composed
// with the project logos, so they are not Markdown.
const welcome = defineCollection({
	loader: glob({ pattern: '*.md', base: './src/content/pages/welcome', generateId: langId }),
	schema: z.object({
		eyebrow: z.string().min(1),
		title: z.string().min(1),
		/** The largest line of the home: what I do. `*...*` marks the part in the accent. */
		headline: z.string().regex(/^[^*]*\*[^*]+\*[^*]*$/, 'una sola parte tra *...*'),
		/** The introduction under it; `{projects}` is where the logos of the featured projects go. */
		intro: z.string().includes('{projects}', { message: 'manca {projects}' }),
		/** Short key and value rows under the introduction. */
		facts: z.array(z.object({ label: z.string().min(1), value: z.string().min(1) })).default([])
	})
});

// The about page: the role, the path as steps (DECISIONS #43), the rest in the body.
const about = defineCollection({
	loader: glob({ pattern: '*.md', base: './src/content/pages/about', generateId: langId }),
	schema: ({ image }) =>
		z.object({
			title: z.string().min(1),
			/** The first paragraph: the role today. */
			lead: z.string().min(1),
			/**
			 * The steps that led here, oldest first. `when` is a year or a word ("poi", "oggi")
			 * where the year is not stated; `project` links a published project. The same steps
			 * in every language.
			 */
			path: z.array(
				z.object({
					when: z.string().min(1),
					title: z.string().min(1),
					note: z.string().min(1),
					project: z.string().min(1).optional()
				})
			),
			certification: z.string().min(1).optional(),
			/** The portrait, one file shared by every language: on the light theme's background. */
			photo: image().optional(),
			/** The same portrait on a dark background, shown in the dark theme. */
			photoDark: image().optional()
		})
});

// The privacy notice: what the site collects, why, where it goes and for how long.
const privacy = defineCollection({
	loader: glob({ pattern: '*.md', base: './src/content/pages/privacy', generateId: langId }),
	schema: z.object({ title: z.string().min(1), updated: isoDate })
});

const contact = defineCollection({
	loader: glob({ pattern: '*.md', base: './src/content/pages/contact', generateId: langId }),
	schema: z.object({
		title: z.string().min(1),
		subtitle: z.string().min(1),
		links: z.array(z.object({ name: z.string().min(1), url: z.string().min(1) })).min(1)
	})
});

// Site texts per language: title, description, section names and UI strings. The schema is
// strict: every language must have all the keys and no extra ones, so a missing translation
// stops the build and the keys are a type (`UiKey` in src/lib/site.ts).
const text = z.string().min(1);
const sections = z
	.object({
		projects: text,
		articles: text,
		method: text,
		now: text,
		about: text,
		agent: text,
		privacy: text,
		changelog: text
	})
	.strict();

const site = defineCollection({
	loader: glob({
		pattern: '*.json',
		base: './src/content/site',
		generateId: ({ entry }) => entry.replace(/\.json$/, '')
	}),
	schema: z
		.object({
			title: text,
			description: text,
			sections,
			/** Description for search engines, for the list pages. */
			sectionDescriptions: sections,
			/** The boot's lines (DECISIONS #37); `{name}` is filled by src/scripts/boot.ts. */
			boot: z
				.object({
					bios: text,
					cpu: text,
					cores: text,
					coresNote: text,
					memory: text,
					theme: text,
					dark: text,
					light: text,
					saved: text,
					system: text,
					language: text,
					languageNote: text,
					start: text,
					mounted: text,
					csp: text,
					fonts: text,
					crt: text,
					agent: text,
					target: text,
					quick: text,
					quickNone: text,
					news: text,
					login: text,
					user: text,
					skip: text
				})
				.strict(),
			ui: z
				.object({
					skipToContent: text,
					language: text,
					home: text,
					welcome: text,
					contacts: text,
					backHome: text,
					pageNotFound: text,
					pageNotFoundNear: text,
					pageNotFoundFar: text,
					pageNotFoundHint: text,
					notFoundGuess: text,
					notFoundSection: text,
					notFoundSearch: text,
					notFoundAsk: text,
					notFoundAskText: text,
					serverError: text,
					serverErrorText: text,
					serverErrorQuote: text,
					serverErrorNoCode: text,
					serverErrorRequest: text,
					serverErrorCopy: text,
					serverErrorCopied: text,
					serverErrorReload: text,
					serverErrorWrite: text,
					serverErrorSubject: text,
					offline: text,
					offlineText: text,
					offlineSaved: text,
					offlineRetry: text,
					copied: text,
					copyLink: text,
					linkCopied: text,
					commandCopied: text,
					emailCopied: text,
					/** The label of the button that copies the email next to its link. */
					copyEmail: text,
					agentPrivacyNote: text,
					privacyUpdated: text,
					changelogSite: text,
					changelogAgent: text,
					changelogProjects: text,
					changelogWriting: text,
					keysMove: text,
					keysOpen: text,
					keysBack: text,
					startHere: text,
					homeAsk: text,
					homeAskNote: text,
					homeAskReading: text,
					homeMethodNote: text,
					methodProofs: text,
					aboutPath: text,
					nowMonth: text,
					nowWritten: text,
					nowMoving: text,
					nowMovingNote: text,
					nowPaused: text,
					nowPausedNote: text,
					nowWeeks: text,
					nowLast: text,
					nowSite: text,
					nowCommits: text,
					featured: text,
					allProjects: text,
					search: text,
					themeLight: text,
					themeDark: text,
					tabs: text,
					tabHome: text,
					menu: text,
					close: text,
					status: text,
					tags: text,
					sort: text,
					statusCompleted: text,
					statusInProgress: text,
					statusMaintained: text,
					statusIdea: text,
					statusArchived: text,
					groupDone: text,
					groupShelf: text,
					sortNewest: text,
					sortOldest: text,
					sortTitle: text,
					noResults: text,
					clearFilters: text,
					searchTags: text,
					noMatches: text,
					clearSelection: text,
					removeFilter: text,
					related: text,
					year: text,
					stack: text,
					private: text,
					repository: text,
					site: text,
					releases: text,
					license: text,
					why: text,
					install: text,
					project: text,
					repo: text,
					showcase: text,
					technologies: text,
					previously: text,
					agentPlaceholder: text,
					agentSend: text,
					agentStop: text,
					agentReset: text,
					agentConnecting: text,
					agentOffline: text,
					agentReconnecting: text,
					agentReconnected: text,
					agentUnreachable: text,
					agentQueued: text,
					agentNoScript: text,
					agentPhaseTriage: text,
					agentPhaseThink: text,
					agentPhaseReason: text,
					agentPhaseWrite: text,
					agentPhaseResume: text,
					agentToolCall: text,
					agentResult: text,
					agentReasoning: text,
					agentBudget: text,
					agentCredit: text,
					agentCredits: text,
					agentNoticeOfftopic: text,
					agentNoticeAbuse: text,
					agentNoticeBudget: text,
					agentNoticeRate: text,
					agentIntentAbout: text,
					agentIntentCode: text,
					agentIntentChat: text,
					agentIntentOfftopic: text,
					agentIntentAbuse: text,
					agentWeightLight: text,
					agentWeightMedium: text,
					agentWeightHeavy: text,
					agentRetrying: text,
					agentRetryIn: text,
					agentRetryNow: text,
					agentRetry: text,
					agentErrorTagProvider: text,
					agentErrorTagTimeout: text,
					agentErrorTagAborted: text,
					agentErrorTagInternal: text,
					agentErrorProvider: text,
					agentErrorTimeout: text,
					agentErrorAborted: text,
					agentErrorInternal: text,
					agentErrorDetails: text,
					agentToolsNote: text,
					agentWork: text,
					agentStepUnit: text,
					agentStepSearch: text,
					agentStepRead: text,
					agentStepProjects: text,
					agentStepRepo: text,
					agentStepFiles: text,
					agentStepFile: text,
					agentStepCode: text,
					agentStepCommits: text,
					agentStepRun: text,
					agentStepBudget: text,
					agentStepDelegate: text,
					agentCountResults: text,
					agentCountLines: text,
					agentCountFiles: text,
					agentCountCommits: text,
					agentCountProjects: text,
					agentAbilities: text,
					agentAbilitySite: text,
					agentAbilitySiteNote: text,
					agentAbilityCode: text,
					agentAbilityCodeNote: text,
					agentAbilityAgents: text,
					agentAbilityAgentsNote: text,
					agentToolSearch: text,
					agentToolRead: text,
					agentTry: text,
					agentAsk1: text,
					agentAsk2: text,
					agentAsk3: text,
					agentToolProjects: text,
					agentToolShow: text,
					agentToolRepo: text,
					agentToolFiles: text,
					agentToolFile: text,
					agentToolCode: text,
					agentToolCommits: text,
					agentToolRender: text,
					agentToolRun: text,
					agentToolDelegate: text,
					agentSubagents: text,
					agentAnswer: text,
					agentChild: text,
					agentChildWorking: text,
					agentChildDone: text,
					agentChildStopped: text,
					agentChildFailed: text,
					agentChildStop: text,
					agentChildClose: text,
					agentChildTask: text,
					agentChildWatch: text,
					agentChildEnd: text,
					agentChildStoppedNote: text,
					agentChildFailedNote: text,
					agentToolDraft: text,
					agentToolBudget: text,
					agentDraft: text,
					agentDraftSubject: text,
					agentDraftContact: text,
					agentDraftSend: text,
					agentDraftSending: text,
					agentDraftSent: text,
					agentOpen: text,
					agentAsk4: text,
					prev: text,
					next: text
				})
				.strict()
		})
		.strict()
});

export const collections = {
	projects,
	projectTexts,
	articles,
	articleTexts,
	method,
	methodTexts,
	now,
	nowTexts,
	changelog,
	changelogTexts,
	welcome,
	about,
	contact,
	privacy,
	site
};
