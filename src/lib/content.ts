import { getCollection, type CollectionEntry } from 'astro:content';
import { featured, languageCodes, tagIds } from './config';
import { orderFeaturedFirst } from './featured';
import type { FormerSlugMap, SlugMap } from './i18n';
import { parseVariantKey, pickVariant, type Variant } from './proposals';

/**
 * The only access to content for pages and endpoints. It joins the shared meta of each
 * project or article to its text in the requested language and enforces at build time the
 * rules the schema alone cannot see: every published item has its text in all languages,
 * every text has its meta, slugs are unique per language, the showcase points to existing
 * published projects.
 */

/** The shared fields of a project. */
export type ProjectMeta = CollectionEntry<'projects'>['data'];
/** The shared fields of an article. */
export type ArticleMeta = CollectionEntry<'articles'>['data'];
/** The status of a project. */
export type ProjectStatus = ProjectMeta['status'];
/** The Lucide icon of a generated cover. */
export type CoverIcon = NonNullable<ProjectMeta['icon']>;

/** A project in one language: meta, text and the raw entry. */
export interface Project {
	id: string;
	lang: string;
	meta: ProjectMeta;
	text: CollectionEntry<'projectTexts'>['data'];
	entry: CollectionEntry<'projectTexts'>;
}

/** An article in one language: meta, text and the raw entry. */
export interface Article {
	id: string;
	lang: string;
	meta: ArticleMeta;
	text: CollectionEntry<'articleTexts'>['data'];
	entry: CollectionEntry<'articleTexts'>;
}

/** A method principle in one language. */
export interface MethodEntry {
	id: string;
	lang: string;
	order: number;
	text: CollectionEntry<'methodTexts'>['data'];
	entry: CollectionEntry<'methodTexts'>;
}

/** An entry of the "now" section in one language. */
export interface NowEntry {
	id: string;
	lang: string;
	date: string;
	/** The project it is mostly about, in the same language. */
	project?: Project;
	title: string;
	entry: CollectionEntry<'nowTexts'>;
}

/** A changelog entry in one language. */
export interface ChangelogEntry {
	id: string;
	lang: string;
	date: string;
	area: CollectionEntry<'changelog'>['data']['area'];
	title: string;
	entry: CollectionEntry<'changelogTexts'>;
}

type TextEntry =
	| CollectionEntry<'projectTexts'>
	| CollectionEntry<'articleTexts'>
	| CollectionEntry<'methodTexts'>
	| CollectionEntry<'nowTexts'>
	| CollectionEntry<'changelogTexts'>;

interface Joined<M, E> {
	id: string;
	meta: M;
	texts: Record<string, E>;
	/** The texts of proposals under review (`it.p23.md`), by language: only in `pnpm dev`. */
	variants: Record<string, Variant<E>[]>;
}

function join<M extends object, E extends TextEntry>(
	kind: string,
	metas: { id: string; data: M }[],
	texts: E[],
	{ drafts = false }: { drafts?: boolean } = {}
): Joined<M, E>[] {
	const byId = new Map<string, Joined<M, E>>(
		metas.map((m) => [m.id, { id: m.id, meta: m.data, texts: {}, variants: {} }])
	);
	const variants: E[] = [];
	for (const text of texts) {
		const [id, lang] = text.id.split('/');
		if (parseVariantKey(lang)) {
			variants.push(text);
			continue;
		}
		const item = byId.get(id);
		if (!item) throw new Error(`${kind}/${id}/${lang}.md senza meta.json`);
		if (!languageCodes.includes(lang))
			throw new Error(`${kind}/${id}/${lang}.md: lingua sconosciuta`);
		item.texts[lang] = text;
	}
	// A build never reads a proposal's text (DECISIONS #50).
	for (const text of import.meta.env.DEV ? variants : []) {
		const [id, key] = text.id.split('/');
		const { base, proposal, variant } = parseVariantKey(key)!;
		const original = byId.get(id)?.texts[base];
		if (!original) throw new Error(`${kind}/${id}/${key}.md: no ${base}.md to be a variant of`);
		// The routes come from the original's slug: a variant cannot move the page.
		if ('slug' in original.data && 'slug' in text.data && original.data.slug !== text.data.slug)
			throw new Error(`${kind}/${id}/${key}.md: a variant keeps the slug of ${base}.md`);
		(byId.get(id)!.variants[base] ??= []).push({ proposal, variant, value: text });
	}
	// Without the `published` field (method, now, changelog) an entry is always published.
	const published = [...byId.values()].filter(
		(item) => drafts || !('published' in item.meta) || item.meta.published !== false
	);
	for (const item of published) {
		const missing = languageCodes.filter((l) => !item.texts[l]);
		if (missing.length)
			throw new Error(`${kind}/${item.id}: manca il testo in ${missing.join(', ')}`);
	}
	for (const lang of languageCodes) {
		const seen = new Map<string, string>();
		for (const item of published) {
			const data = item.texts[lang].data;
			if (!('slug' in data)) continue;
			const slug = data.slug;
			if (seen.has(slug))
				throw new Error(
					`${kind}: slug "${slug}" (${lang}) usato da ${seen.get(slug)} e ${item.id}`
				);
			seen.set(slug, item.id);
		}
	}
	// A former slug must lead to one item only, and never shadow a live one.
	const live = new Set(
		published.flatMap((item) =>
			Object.values(item.texts).flatMap((t) => ('slug' in t.data ? [t.data.slug] : []))
		)
	);
	const former = new Map<string, string>();
	for (const item of published)
		for (const t of Object.values(item.texts)) {
			if (!('formerSlugs' in t.data)) continue;
			for (const slug of t.data.formerSlugs ?? []) {
				if (live.has(slug))
					throw new Error(`${kind}/${item.id}: former slug "${slug}" is a live slug`);
				const owner = former.get(slug);
				if (owner && owner !== item.id)
					throw new Error(`${kind}: former slug "${slug}" used by ${owner} and ${item.id}`);
				former.set(slug, item.id);
			}
		}
	return published;
}

function loadAll() {
	return (async () => {
		const [pm, pt, am, at, mm, mt, nm, nt, cm, ct] = await Promise.all([
			getCollection('projects'),
			getCollection('projectTexts'),
			getCollection('articles'),
			getCollection('articleTexts'),
			getCollection('method'),
			getCollection('methodTexts'),
			getCollection('now'),
			getCollection('nowTexts'),
			getCollection('changelog'),
			getCollection('changelogTexts')
		]);
		const projects = join('projects', pm, pt);
		// In `pnpm dev` a draft article reads as published, so it can be read in place. A build
		// never shows one.
		const articles = join('articles', am, at, { drafts: import.meta.env.DEV });
		const method = join('method', mm, mt);
		const now = join('now', nm, nt);
		const changelog = join('changelog', cm, ct);
		// The earlier iterations are the same in every language: only the note changes.
		for (const p of projects) {
			const shape = (lang: string) =>
				JSON.stringify((p.texts[lang].data.previously ?? []).map((x) => [x.name, x.year]));
			const [first, ...rest] = languageCodes;
			for (const lang of rest) {
				if (shape(lang) !== shape(first))
					throw new Error(`projects/${p.id}: \`previously\` diverso tra ${first} e ${lang}`);
			}
		}
		// The home shows a note's quote: a language without it would show another note's.
		for (const m of method) {
			const has = languageCodes.map((lang) => m.texts[lang].data.quote !== undefined);
			if (has.some((x) => x !== has[0]))
				throw new Error(`method/${m.id}: \`quote\` presente solo in alcune lingue`);
		}
		const publishedIds = new Set(projects.map((p) => p.id));
		// A tag is a filter: one that narrows the list to a single project, or to none, does not
		// belong in the vocabulary.
		for (const id of tagIds) {
			const count = projects.filter((p) => p.meta.tags.includes(id)).length;
			if (count < 2)
				throw new Error(`tags.json: "${id}" is on ${count} published projects, it needs 2`);
		}
		// The about page's steps are the same in every language: only the words change.
		const about = await getCollection('about');
		const steps = (lang: string) =>
			JSON.stringify(about.find((a) => a.id === lang)?.data.path.map((s) => s.project ?? '') ?? []);
		for (const lang of languageCodes.slice(1)) {
			if (steps(lang) !== steps(languageCodes[0]))
				throw new Error(`pages/about: \`path\` diverso tra ${languageCodes[0]} e ${lang}`);
		}
		for (const step of about.flatMap((a) => a.data.path)) {
			if (step.project && !publishedIds.has(step.project))
				throw new Error(`pages/about: "${step.project}" non è un progetto pubblicato`);
		}
		// The Now page shows a project's line in the page language: none or all of them.
		for (const p of projects) {
			const has = languageCodes.map((lang) => p.texts[lang].data.now !== undefined);
			if (has.some((x) => x !== has[0]))
				throw new Error(`projects/${p.id}: \`now\` presente solo in alcune lingue`);
		}
		// The proofs point to the same places in every language, and to published projects.
		for (const m of method) {
			const target = (lang: string) =>
				JSON.stringify(m.texts[lang].data.proofs.map((p) => p.project ?? p.page ?? p.url));
			const [first, ...rest] = languageCodes;
			for (const lang of rest) {
				if (target(lang) !== target(first))
					throw new Error(`method/${m.id}: \`proofs\` diverse tra ${first} e ${lang}`);
			}
			for (const p of m.texts[first].data.proofs) {
				if (p.project && !publishedIds.has(p.project))
					throw new Error(`method/${m.id}: "${p.project}" non è un progetto pubblicato`);
			}
		}
		if (featured.method && !method.some((m) => m.id === featured.method)) {
			throw new Error(`featured.json: "${featured.method}" non è una nota del metodo`);
		}
		for (const id of featured.projects) {
			if (!publishedIds.has(id))
				throw new Error(`featured.json: "${id}" non è un progetto pubblicato`);
		}
		for (const item of now) {
			if (item.meta.project && !publishedIds.has(item.meta.project)) {
				throw new Error(`now/${item.id}: "${item.meta.project}" non è un progetto pubblicato`);
			}
		}
		return { projects, articles, method, now, changelog };
	})();
}

let cache: ReturnType<typeof loadAll> | null = null;

// The text of an item in a language: the original, or the variant of a proposal that is on.
const textOf = <M, E>(item: Joined<M, E>, lang: string): E =>
	pickVariant(item.texts[lang], item.variants[lang] ?? []);

function load() {
	cache ??= loadAll();
	return cache;
}

/** Published projects in one language, most recent first. */
export async function getProjects(lang: string): Promise<Project[]> {
	const { projects } = await load();
	return projects
		.map((p) => {
			const entry = textOf(p, lang);
			return { id: p.id, lang, meta: p.meta, text: entry.data, entry };
		})
		.sort(
			(a, b) =>
				b.meta.created.localeCompare(a.meta.created) || a.text.title.localeCompare(b.text.title)
		);
}

/** Published articles in one language, most recent first. */
export async function getArticles(lang: string): Promise<Article[]> {
	const { articles } = await load();
	return articles
		.map((a) => {
			const entry = textOf(a, lang);
			return { id: a.id, lang, meta: a.meta, text: entry.data, entry };
		})
		.sort((a, b) => b.meta.date.localeCompare(a.meta.date));
}

/** The home showcase: the featured projects in the given order, then the most recent, at most six. */
export async function getShowcase(lang: string): Promise<Project[]> {
	const projects = await getProjects(lang);
	return orderFeaturedFirst(projects, featured.projects).slice(0, 6);
}

/** The method principles in one language, in their set order. */
export async function getMethod(lang: string): Promise<MethodEntry[]> {
	const { method } = await load();
	return method
		.map((m) => {
			const entry = textOf(m, lang);
			return { id: m.id, lang, order: m.meta.order, text: entry.data, entry };
		})
		.sort((a, b) => a.order - b.order);
}

/** The "now" notes in one language, most recent first, with the project they are about. */
export async function getNow(lang: string): Promise<NowEntry[]> {
	const [{ now }, projects] = await Promise.all([load(), getProjects(lang)]);
	const byId = new Map(projects.map((p) => [p.id, p]));
	return now
		.map((n) => ({
			id: n.id,
			lang,
			date: n.meta.date,
			project: n.meta.project ? byId.get(n.meta.project) : undefined,
			title: textOf(n, lang).data.title,
			entry: textOf(n, lang)
		}))
		.sort((a, b) => b.date.localeCompare(a.date));
}

/** The slug of every item in every language, for the translation of URLs. */
export async function getSlugMap(): Promise<SlugMap> {
	const { projects, articles, method } = await load();
	const toMap = (items: { id: string; texts: Record<string, TextEntry> }[]) =>
		Object.fromEntries(
			items.map((item) => [
				item.id,
				Object.fromEntries(
					Object.entries(item.texts).map(([lang, t]) => [lang, 'slug' in t.data ? t.data.slug : ''])
				)
			])
		);
	return { projects: toMap(projects), articles: toMap(articles), method: toMap(method) };
}

/** The former slugs of every item, for the redirect of the URLs it had before a rename. */
export async function getFormerSlugs(): Promise<FormerSlugMap> {
	const { projects, articles, method } = await load();
	const toMap = (items: { id: string; texts: Record<string, TextEntry> }[]) =>
		Object.fromEntries(
			items.flatMap((item) =>
				Object.values(item.texts).flatMap((t) =>
					'formerSlugs' in t.data ? (t.data.formerSlugs ?? []).map((s) => [s, item.id]) : []
				)
			)
		);
	return { projects: toMap(projects), articles: toMap(articles), method: toMap(method) };
}

/**
 * The home's text in one language, with the projects of its introduction: the featured ones of
 * `featured.json`, in their order, each with a logo.
 */
export async function getWelcome(
	lang: string
): Promise<{ page: CollectionEntry<'welcome'>; projects: Project[] }> {
	const [page, all] = await Promise.all([getPage('welcome', lang), getProjects(lang)]);
	const byId = new Map(all.map((p) => [p.id, p]));
	const projects = featured.projects.map((id) => {
		// Published is already checked on load; the introduction shows the project by its logo alone.
		const project = byId.get(id);
		if (!project?.meta.logo) throw new Error(`featured.json: "${id}" non ha un logo`);
		return project;
	});
	return { page, projects };
}

/** The proposals' variants of a per-language entry (`it.p5` for `it`), in `pnpm dev` only. */
export function variantsOf<E extends { id: string }>(entries: E[], lang: string): Variant<E>[] {
	if (!import.meta.env.DEV) return [];
	return entries.flatMap((e) => {
		const key = parseVariantKey(e.id);
		return key?.base === lang ? [{ proposal: key.proposal, variant: key.variant, value: e }] : [];
	});
}

/** A single page (welcome, about, contact) in one language. */
export async function getPage<C extends 'welcome' | 'about' | 'contact' | 'privacy'>(
	collection: C,
	lang: string
): Promise<CollectionEntry<C>> {
	const entries = await getCollection(collection);
	const entry = entries.find((e) => e.id === lang);
	if (!entry) throw new Error(`pages/${collection}/${lang}.md mancante`);
	return pickVariant(entry, variantsOf(entries, lang)) as CollectionEntry<C>;
}

/** The changelog in one language, most recent first. */
export async function getChangelog(lang: string): Promise<ChangelogEntry[]> {
	const { changelog } = await load();
	return changelog
		.map((c) => ({
			id: c.id,
			lang,
			date: c.meta.date,
			area: c.meta.area,
			title: textOf(c, lang).data.title,
			entry: textOf(c, lang)
		}))
		.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}
