# CLAUDE.md - esse.dev

Personal portfolio, main domain `esse.dev` (`site` in `astro.config.mjs`), repo
`essedev/esse.dev` (it was `simonesalerno.it`). Worker and package stay `simonesalerno`:
renaming the Worker creates a new one, without Durable Object, secrets and domain.
`simonesalerno.it` and `www` point to `esse.dev` with a 301 Redirect Rule in the Cloudflare
panel (zone `simonesalerno.it`, path and query string kept), never in the code. The domain
stays attached to the Worker: its proxied record is what the rule acts on. The mail (MX) on
`simonesalerno.it` is not affected. Astro 7 + strict TS + Tailwind 4, Svelte 5
islands, deployed on Cloudflare Workers; a page is an agent (Durable Object with
pi-durable, models from OpenRouter). The why of the choices is in `docs/ARCHITECTURE.md`
and `docs/DECISIONS.md`; state and log in `docs/ROADMAP.md`, `docs/BACKLOG.md` and `docs/CYCLES.md`.

Public repository: code, comments, docs and commits in English; README.md is mirrored in
README.it.md in the same commit. Language rules and glossary in `docs/CONVENTIONS.md`.

## Commands

- `pnpm dev` - Astro dev server on :4321.
- `pnpm build` - static build + Worker in `dist/`.
- `pnpm preview` - build and `wrangler dev` on :8787 (production behavior).
- `pnpm check` - astro check plus `tsc -p tsconfig.worker.json` (the Worker code has the
  Cloudflare runtime types, which clash with the DOM ones).
- `pnpm lint` - prettier --check, eslint (doc comments required on the exports of `src/lib`
  and `src/agent`) and `scripts/check-prose.py` (Italian outside the paths in `.prose-allow`;
  README pair aligned). `pnpm format` to write.
- `pnpm test:unit` - Vitest. `pnpm test:e2e` - Playwright. `pnpm test:ci` - both.
- `pnpm eval:decision` - evaluates decision models on the triage set `tests/eval/triage.json`
  (real calls via OpenRouter, after a build; outside `test:ci`). `--models a,b` compares them,
  `--neutral` tests opaque option names, `--max-cost` caps the spend. Rerun if questions,
  thresholds or the model change.
- `pnpm indexnow` - sends the live sitemap's URLs to Bing and the other IndexNow engines
  (`scripts/indexnow.ts`, key in `public/<key>.txt`); run it after a release.
- `pnpm favicons` - regenerates the favicons in `public/` from
  `scripts/generate-favicons.ts`.
- `pnpm pwa-screenshots` - recaptures the manifest's screenshots (`public/pwa/`) from a build
  of its own; rerun when the home changes visibly. A build fails while one is missing.
- `pnpm generate-types` - regenerates `worker-configuration.d.ts` after every change to
  `wrangler.jsonc`.
- `pnpm deploy` - build + wrangler deploy.

Quality gate before a non-trivial commit and ALWAYS before a push:
`pnpm lint && pnpm check && pnpm build && pnpm test:ci`. There is no remote CI: the deploy
happens via Cloudflare Workers Builds on push, the gate is local.

The E2E tests run against the build served by `wrangler dev` on :8788, not against the dev
server: redirects, headers, CSP, 404 and the Durable Object exist only there. Playwright
rebuilds and starts its own server every time. Automated browsers skip the boot
(`navigator.webdriver`, DECISIONS #37): to see it, override that in an init script as
`tests/e2e/boot.spec.ts` does. Every build rewrites `dist/` under a running
`wrangler dev`: the preview on :8787 answers 404 until you restart it (also after the E2E
tests). An orphan `workerd` on one of these ports serves old assets: close it. Likewise
`pnpm check` rebuilds the Vite cache (`node_modules/.vite`) under a running `pnpm dev`: the
Svelte islands stop hydrating (404 on dependencies, then "reading 'call'") until you stop
it, delete the cache and restart it.
The preview registers the service worker on `localhost:8787` (DECISIONS #47): pages come from
the network first, but a stale worker or cache is cleared in DevTools, Application, Storage.
The E2E tests block service workers except in `tests/e2e/pwa.spec.ts`: `page.route` does not
see the requests a worker answers.
Replacing an image file keeps the old one on screen in dev: the image endpoint answers
`immutable` and wrangler's emulated cache (`.wrangler/state/v3/cache`) keys it by URL, not by
content. Stop the dev server, delete that folder, restart, and hard-reload the browser.
Production is not affected: built images carry a content hash. An edited `meta.json` can
stay invisible in dev even after a restart: delete `.astro/data-store.json` and
`node_modules/.astro/data-store.json`.

Secrets in `.dev.vars` (excluded from git, template in `.dev.vars.example`), read by
`wrangler dev` and copied into `dist/server/` by the build; in production
`wrangler secret put`.

## Content

- One folder per item in `src/content/{projects,articles,method,now,changelog}/`, with `meta.json`
  (shared fields) and `<lang>.md` (translated frontmatter and body). Single pages
  (welcome, about, contact) in `src/content/pages/<page>/<lang>.md`.
- Schemas in `src/content.config.ts`: a new field is added only there, the types come from
  `CollectionEntry`.
- `src/lib/content.ts` is the only access to content. It joins meta and text and fails the
  build if a language is missing, a text has no meta, a slug repeats or the showcase points
  to an unpublished project. A renamed slug that ever went live stays in the text's
  `formerSlugs`: the catch-all redirects it with a 301. A project to hide goes to
  `published: false`; one that must not be named is deleted, since the files are public
  (DECISIONS #21). Which projects, how to tell them and the site's voice: `docs/features/progetti.md`. The repo is public and the
  agent reads its docs: no client or reserved project names in any file.
- A change a visitor notices (a page, an agent ability, projects added or reworked) brings
  its entry in `src/content/changelog/<date>-<slug>/` in the same push, written before
  proposing it; refactors, tests and docs do not (DECISIONS #35). One entry per release,
  in the site's voice, links to the pages it touched and never to a private repo.
- An article can be `<lang>.mdx` (only articles, DECISIONS #45): charts and diagrams instead of
  images, with `<View>`, `<Flow>`, `<Attempts>` and `<Beside>` from `src/components/article/`, passed by
  `[slug].astro` and never imported in the text. Inside them no client code: static HTML. A new
  one is added to the `components` of that page. In `pnpm dev` a draft (`published: false`) is
  visible at its URL, in a build never.
- Site texts and UI strings: `site` collection (`src/content/site/<lang>.json`), read with
  `getSite(lang)` and `translator(lang)` from `src/lib/site.ts`. Strict schema: a new key
  goes in the schema and in every language, and becomes a type (`UiKey`).
- Configuration in `src/config/` (languages, routes per language, showcase, project tags),
  validated on import by `src/lib/config.ts`.
- Project tags are filters: 1-4 ids from `src/config/tags.json` in `meta.json`, the kind of
  project first and the language last; the build fails on a tag with fewer than 2 published
  projects. Technologies go in `stack`, shown on the page and read by the agent.
- Astro's standard where it exists (collections, `@astrojs/rss`, Fonts API). The sitemap is
  hand-written: `@astrojs/sitemap` does not know the translated slugs. Its stylesheet
  (`src/pages/sitemap.css.ts`) reads color tokens from `global.css`: renaming one there
  fails the build until the list in that file follows.
- `/llms.txt` (`src/pages/llms.txt.ts`) is built from the same collections as the sitemap, in
  the default language: a new section or collection goes in both.
- In Markdown commands go in backticks: Astro's typography turns `--` into a long dash
  outside code.

## Proposals under review

- A change to judge on the page before deciding is a proposal (DECISIONS #50): a branch per
  variant, written as plain code. `pnpm review start <name>` serves the review (view with
  the overlay on the first free port from :4770, esse.dev's Portsage range, base on the next;
  it prints both); `pnpm review edit p23-a` puts the author worktree
  (`../esse.dev-review/author`) on that branch, with the commit format printed. `--on p19-a`
  grows it on another proposal, which it then requires.
- A proposal out of the view because it changes the same lines as another: `pnpm review
resolve p6-a p60-a`, resolve the conflict once in the author worktree, commit.
- `pnpm review accept p23 [b]` cherry-picks onto main (clean, on main); then `pnpm review
sync` rebases the others. Never commit in the view or base worktrees: the overlay checks
  out over them.

## i18n and routing

- Pages: `src/pages/[lang]/index.astro`, `[lang]/[section]/index.astro` (sections),
  `[lang]/[section]/[slug].astro` (details). `section` is the localized route (`progetti`,
  `writing`...); the logical sections are in `SECTIONS` of `src/lib/i18n.ts`.
- The logic is in pure functions in `src/lib/i18n.ts` (`sectionOf`, `routeOf`,
  `translateSlug`, `getLanguageUrl`, `resolveRedirect`): do not reimplement it inline. The
  routes of earlier versions (`blog`, `informazioni`) go through `LEGACY_ROUTES`.
- Only `src/pages/index.ts` (language from `Accept-Language`), `src/pages/[...path].astro`
  (redirect to the canonical URL or 404 with suggestions), `src/pages/500.astro` and
  `/agents/site-agent/*` (the agent, dispatched by `src/worker.ts`) run on the Worker.
  Everything else is static.

## SEO

- Canonical, hreflang and JSON-LD: pure helpers in `src/lib/seo.ts`. The OG images have their
  rule (below).

## Worker

- Code that runs only on the Worker must be excluded from `tsconfig.json` and included in
  `tsconfig.worker.json`.
- On the Worker a `fetch` detached from its object (saved in a field) throws "Illegal
  invocation"; in Node and in tests it does not. Wrap it:
  `(input, init) => fetch(input, init)`.

## Rules by path

They load when a matching file is read; the rest of this file holds for every file.

- `.claude/rules/workspace-ui.md`: the design system (shell, tokens, themes, glass, icons,
  motion), for components, layouts, styles, scripts, pages and concepts.
- `.claude/rules/agent.md`: the agent (models, budget, tools, its tests).
- `.claude/rules/og.md`: the Open Graph images and satori's gotchas.

## Conventions

- Tabs, 100 columns, single quotes, no trailing comma (`.prettierrc`). The content Markdown
  is excluded from prettier.
- No em dash or section sign, not even in the content Markdown.
- Mockups and visual variants: HTML files in `docs/concepts/`, labeled A, B, C; superseded
  ones go to `docs/archive/concepts/`.

## Do not touch without reason

- Security headers in two places to keep aligned: `public/_headers` for static assets,
  `src/middleware.ts` for the Worker's responses.
- CSP in `astro.config.mjs` (`security.csp`): a new external domain must be added there.
  `frame-ancestors` must stay in the header: in the meta tag it is ignored.
  Astro hashes the scripts it bundles, not an `is:inline` one: an inline script gets its hash
  in `scriptDirective.hashes`, computed from its file as `theme-init.js` does.
- Shiki is off (`markdown.syntaxHighlight: false`): it uses inline styles that the CSP
  blocks. If code highlighting is needed, Prism with a stylesheet.
