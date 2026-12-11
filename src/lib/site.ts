import { getCollection, type CollectionEntry } from 'astro:content';
import { languageCodes } from './config';
import { variantsOf } from './content';
import { pickVariant } from './proposals';

/**
 * The site texts per language, from the `site` collection (`src/content.config.ts`). The
 * strict schema guarantees every language has all the UI keys.
 */

/** The texts of one language. */
export type SiteText = CollectionEntry<'site'>['data'];
/** A key of the UI strings. */
export type UiKey = keyof SiteText['ui'];
/** Looks up a UI string. */
export type Translate = (key: UiKey) => string;

/** The site texts of one language. */
export async function getSite(lang: string): Promise<SiteText> {
	const entries = await getCollection('site');
	const entry = entries.find((e) => e.id === lang);
	if (!entry)
		throw new Error(`content/site/${lang}.json mancante (lingue: ${languageCodes.join(', ')})`);
	// A proposal under review can bring its own copy of the texts (`it.p20.json`, DECISIONS #50).
	return pickVariant(entry, variantsOf(entries, lang)).data;
}

/** A translator for a language: `const t = await translator('it'); t('back')`. */
export async function translator(lang: string): Promise<Translate> {
	const { ui } = await getSite(lang);
	return (key) => ui[key];
}
