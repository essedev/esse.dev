import type { APIRoute } from 'astro';
import { languageCodes } from '../../lib/config';
import { getChangelog, getShowcase } from '../../lib/content';
import { projectLogo } from '../../lib/project-pictures';
import { getSite } from '../../lib/site';
import type { ScreenData } from '../../scripts/city/screens';

// What the city's screens and blimps show (src/scripts/city/screens.ts), per language: the
// showcase projects with their logos and the latest changelog entry. Built from the same
// collections as the pages, so a screen names only what the site publishes.
export const GET: APIRoute = async ({ site }) => {
	const data: ScreenData = {};
	for (const lang of languageCodes) {
		const { sections } = await getSite(lang);
		const [latest] = await getChangelog(lang);
		data[lang] = {
			site: site?.host ?? '',
			labels: { projects: sections.projects, changelog: sections.changelog },
			projects: await Promise.all(
				(await getShowcase(lang)).map(async (p) => ({
					name: p.text.title,
					logo: (await projectLogo(p))?.dark.src
				}))
			),
			changelog: latest ? { date: latest.date, title: latest.title } : undefined
		};
	}
	return Response.json(data);
};
