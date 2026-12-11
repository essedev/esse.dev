# Cycles

Chronological log of the project's work cycles. Each cycle records goal, work done (with
commit references), checks and what remains. It serves to pick up the thread between one
session and the next. High-level planning lives in `docs/ROADMAP.md`.

Older cycles are in `docs/archive/` (Cycles 1-6 in `CYCLES-1-6.md`, 7-8 in
`CYCLES-7-8.md`, 9-10 in `CYCLES-9-10.md`, 11-12 in `CYCLES-11-12.md`, 13-14 in
`CYCLES-13-14.md`, 15-16 in `CYCLES-15-16.md`, 17-18 in `CYCLES-17-18.md`, 19-20 in
`CYCLES-19-20.md`, 21-22 in `CYCLES-21-22.md`, 23-24 in `CYCLES-23-24.md`, 25-26 in
`CYCLES-25-26.md`).

---

## Cycle 27 - Agent mail, Safari's bars, the home, a tab bar on phones (2026-10-08 / 2026-10-12)

`draft_message` in production, then phones and the home from concepts L and M (`6ae5c18` ..
`72a08c5`).

- **Agent mail:** `hello@esse.dev` confirmed as `MAIL_TO`, sent through Cloudflare Email
  Service and not Email Routing, which would take the MX of the domain's mail (Qboxmail).
  The real Turnstile site key lives in the code, chosen by host (`turnstileSiteKey` in
  `src/agent/draft.ts`): it is public, and dev, preview and the E2E tests run on localhost,
  where the real widget refuses to load; a key set at build still wins.
- **Delivery note (#29):** after a send or a failure the server writes a note for the model
  into the conversation, without a run, so the agent answers "was it sent?" right; the page
  drops the entry.
- **Safari's bars:** Safari 26 ignores `theme-color` and tints its bars from the html
  background or from a fixed element on each edge. The html background becomes the
  wallpaper's edge, measured on its frame (`--color-bar-top`, `--color-bar-bottom`); on phones
  two solid fixed strips carry the edge colors and the closed drawer backdrop leaves the
  page, since Safari samples it even at opacity 0. The window stays still and only the pane
  scrolls, so the bottom bar never shrinks (rule in `.claude/rules/workspace-ui.md`).
- **Touch:** no zoom on double tap (`touch-action: manipulation`, on the pane too) or on
  focusing a field (16 px on touch screens); one short placeholder for the agent, "Ask me
  anything", and a one-line privacy note under its field.
- **Agent:** "the site" means the esse.dev repo when the question is how it is built; a
  conversation coming back shows only its loading line.
- **Content:** Wavelength hidden while it is rebuilt for a hackathon. The LED legend moves
  from the sidebar's status line to the projects list, only for the statuses it contains.
- **Home (#30):** concept L (`docs/concepts/concept-l-home.html`), variant G. The name goes
  to a status line (still the h1), the largest line is what Simone does; the welcome text
  lives in the frontmatter (`headline`, `intro` with the logos of `tools`). "Where to start"
  becomes three equal cards: the agent with its first question, the lead project on its
  cover, the method with a `quote` from its notes. Three short rounds on the shadow of the
  stacked logos, which ended as a light drop-shadow following their shape.
- **Mobile navigation (#31):** concept M (`docs/concepts/concept-m-nav-mobile.html`),
  variant C. A tab bar under the pane (`TabBar.astro`) with Home, Projects, the agent raised
  at the center, Method and Menu; Menu opens the list as a sheet from below in place of the
  drawer from the left, and the toolbar loses the index button and the magnifier. A tap
  plays the tab icon's gesture (`data-play`), the sheet's blocks rise in turn.
- **Tests:** unit on the Turnstile key by host and on the headline's accent
  (`emphasis.test.ts`); E2E on the tab bar and the sheet in `navigation.spec.ts`.
- **Next step:** the Open items of the ROADMAP; the tab bar and Safari's bar colors on a
  real iPhone.

## Cycle 28 - The domain move, a readable sitemap, the agent reads its credits (2026-10-12)

Finishing touches after the move to `esse.dev` and one agent gap (`88cccde` .. `bed0389`).

- **Redirects:** `simonesalerno.it` and `www` go to `esse.dev` with a Cloudflare Redirect
  Rule that keeps path and query string. The catch-all's redirect to the canonical URL
  becomes a 301 (it was a 302): the target depends only on the path, and the old URLs,
  those from `simonesalerno.it` included, pass their ranking on (#10). Search Console
  stays to do (ROADMAP, Open).
- **Sitemap in a browser (#32):** it opened as raw XML. An `xml-stylesheet` instruction
  points to `/sitemap.css` (`src/pages/sitemap.css.ts`), CSS on the XML and not XSLT, which
  Chrome removes from stable on 2026-11-17. The stylesheet is generated at build from the
  color tokens of both themes in `global.css` (`src/lib/css-tokens.ts`) and Departure
  Mono's URL from the Fonts API: a renamed token fails the build instead of drifting.
- **`get_budget`:** asked for its credits, the agent searched the site's code twice and
  still could not tell the balance. The prompt now states the credit rules, `get_budget`
  returns the credits left like the page's counter (the lowest of visitor, IP and site),
  and Jev puts these questions in `chat`, whose short mode allows only this tool (#12).
  Three new cases in Jev's set.
- **Tests:** unit on reading the tokens (`css-tokens.test.ts`) and on `get_budget`; E2E on
  the 301s and on the styled sitemap.
- **Next step:** Search Console for `esse.dev`; the Open items of the ROADMAP.

## Cycle 29 - Sub-agents in the background, on the field (2026-10-27)

`delegate` stops holding the main turn, then the page shows the children from concept N
(`d3839b3` .. `40ee4a8`).

- **Background (#33):** `delegate` starts 1 to 3 sub-agents owned by a background anchor
  and returns at once, so the visitor keeps talking. A reporter task per child waits for
  the answer, charges it and posts the findings as a new message that starts a turn; a
  stopped child, or a report with no credits left, becomes a model-only note. Each child's
  worst case is held back from the budget while it works, at most 3 work at once, and a
  `sub-agents` prompt section gives the model their real state. A child's session is
  read-only on the socket (watch and stop); a reset stops the children first. One child
  is now allowed (the minimum was 2). Measured in preview: one child on a file, main
  answer in 7 s, report in 14 s, about 15 credits.
- **On the page (#34):** concept N (`docs/concepts/concept-n-subagenti.html`), variant B,
  simulated on a real preview conversation in both themes at 390 px. The children sit as
  chips on the field's glass panel and as rows of the `delegate` card; either opens the
  child's transcript live in a sheet above the field (`ChildSheet.svelte`), on the child's
  own read-only socket, with Stop and Esc, while the field stays usable. A report reads as
  its own line with the findings folded, never as the visitor's message, and does not
  count as one. A reset also empties the children list.
- **Tests:** unit on the held-back reserve, the report round-trip (`parseReport`), a single
  task passed without the array and the prompt section; an E2E in `agent-states.spec.ts`
  with chips, live sheet and report line on the fake socket.
- **Next step:** the sheet's height on phones (chips and field leave it about half the
  screen); the Open items of the ROADMAP.

## Cycle 30 - Projects refreshed, a changelog, the boot, the chat by turn (2026-10-27)

Projects, a page for visitors, the first visit and the agent page, after the sub-agents of
Cycle 29 (`be295b9` .. `f247b2f`).

- **Projects (M16):** Relay, Media Hub and Nexus brought up to date with new covers; Watch
  OS retold on ESP-Brookesia, in progress again, the C version in `previously`. Varco joins
  the showcase in Portsage's place, with its map and share image as cover, and the Milan
  entry folds into it as its `previously`; Floppy enters the registry, then the showcase in
  mcpbelt's place, covered with its landing hero. pgbee's cover is a frame of its video.
- **Changelog (#35):** a hand-written `changelog` collection, one entry per release, at
  `/en/changelog` and `/it/modifiche`, linked in the status line and in the agent's index;
  the history rebuilt from git and the cycles.
- **Sub-agents that talk (#36):** a `tell` tool tried on `spike/subagent-tell` and kept off
  main: no child called it on its own, and a late message replaced the findings.
- **Boot (#37):** concept O (`docs/concepts/concept-o-avvio.html`), variant D with D1. The
  first visit boots the site like a computer (about 6 s of log with the site's real data,
  then the interface loading as a skeleton); a new release or a week away gets the short
  boot naming the changelog entries not seen; any input skips it. Decided inline before the
  first paint, so the headline stays the LCP.
- **Home:** "Where to start" pinned to the bottom of the pane on tall screens.
- **Agent page (#38, #39):** concepts P and Q. The empty page shows three abilities with
  the token each becomes, in place of the tools by name; the chat reads by turn, the
  question in a lilac bubble, the work under one header as tokens with a sentence and what
  came back. A sub-agent's sheet uses the same tokens (`StepToken.svelte`,
  `StepDetail.svelte`) on a lighter veil. Fixes: the sheet takes the answers' typography,
  `delegate`'s arguments are read through `delegateArgs` as the server does (no more
  "affida 0 lavori"), short status labels, and the children numbered 1, 2, 3 in the
  conversation instead of by the object's id.
- **Dev:** Cloudflare quick tunnels allowed as dev server hosts.
- **Tests:** unit on the step sentences (`steps.test.ts`); E2E on the boot
  (`boot.spec.ts`), the turn view and the sub-agent tokens (`agent-states.spec.ts`) and the
  changelog page (`workspace.spec.ts`).
- **Next step:** the sub-agents' sheet on phones; rereading the project entries with Simone;
  Search Console for `esse.dev`.

## Cycle 31 - Tidier on phones (2026-10-28)

Layout fixes below 640 px and on the tab bar (`c4b0f35` .. `660572f`), with the changelog
entry `2026-10-28-mobile` (merged into `2026-10-28-pagine` with Cycle 32, one entry per release).

- **Toolbar:** its side padding follows `--pad`, the pane's text margins, at every width.
- **Tab bar:** a lighter glass on phones (`bg-panel/55`, no glass shadow).
- **Agent field:** its distance from the bottom of the pane is `--dock-gap` in
  `global.css`, 1.25rem below `lg` so the field clears the agent disc rising over the tab
  bar, 0.75rem from `lg`; shared by `AgentChat.svelte` and `AgentFallback.astro`.
- **Home:** the facts stack value under label below `sm`; the label column left the values
  about 200 px and every line wrapped.
- **Projects:** the list's filters share one row on phones (`CollectionBrowser.svelte`).
- **Next step:** unchanged from Cycle 30.

## Cycle 32 - The listing pages rebuilt: projects, method, now, about (2026-10-28)

Four concepts, one per listing page (`84b518e`), each chosen with Simone and built in a
commit of its own (`962be19` .. `a4ce159`); one changelog entry for the release
(`24895ca`).

- **Projects (#40):** concept R, variant C. Grouped by status: in progress as wide rows
  with the cover, the showcase first with its badge; maintained and completed, ideas and
  archived as compact rows with the logo. The groups replace the status filter; covers and
  logos resolved at build (`project-pictures.ts`).
- **Method (#41):** concept S, variant A. Each note's line in large type next to up to three
  proofs (`proofs` in the frontmatter: a project, a page or a public URL, each with a note),
  checked at build. Every note has a `quote` now; the home's card takes the one named in
  `featured.json` (`method`).
- **Now (#42):** concept T, variant D. A dated note by hand, then the site and the projects
  in progress with their `now` line, eight weeks of commits and the last one, moved to
  "Paused" after 21 days idle. Read from GitHub at build, dates and counts only, private
  repos through `activityRepo` and `GITHUB_ACTIVITY_TOKEN`, separate from the agent's
  token; an unreadable repo falls back to `updated` in `meta.json`. A new dated note
  (`2026-10-sito-varco`); a note's `project` is optional now. After the first deploy, where
  three of eleven requests hung for the whole timeout, a stalled or overloaded request
  (timeout, 403, 429, 5xx) is asked again twice with a growing wait, four repos at a time;
  a 404 still fails at once (`3bd0c38`).
- **About (#43):** concept U, variant A. `lead`, `path` (steps with `when`, title, note,
  optional project) and `certification` in the frontmatter, also in the agent's index; an
  optional `photo` that opens the "Scrivimi" column, none shown until there is one.
- **Changelog:** the phone fixes' entry merged into `2026-10-28-pagine`, one entry per
  release (#35).
- **Tests:** unit on grouping (`listing.test.ts`) and on weeks, pause and bars
  (`activity.test.ts`), plus the retry and the 404 that fails at once; the listing E2E
  follows the groups.
- **Next step:** the photo and its position; `GITHUB_ACTIVITY_TOKEN` in the Workers Builds
  variables, without it production reads only the public repos; Zeno's repo, local only,
  now private on GitHub with its `activityRepo`; Copilota's private repo is not read, so it shows
  a `meta.json` date; rereading the method's lines and the projects' `now` lines with
  Simone.

## Cycle 33 - Writing on hold, the Yellow Tech work told with the team (2026-11-01)

The only article taken down and Writing hidden while empty (`f670545`, #44); the article
rewritten as a draft (`beabbb9`); about and home in the new register (`8e930d3`,
`053049b`). Changelog entry `2026-11-01-scritti`.

- **Writing (#44):** the January 2025 article described the SvelteKit site on Pages and
  promised a follow-up that never came, and the agent indexed it as current. With no
  published article the section has no list row (`workspace.ts`), no listing page
  (`getStaticPaths`), no sitemap entry and no 404 suggestion; the RSS feed stays up, empty.
- **Draft:** `il-mio-nuovo-laboratorio` rewritten from scratch, `published: false`, dated
  2026-11-01.
- **About and home:** lead, meta description and the home's company paragraph follow the
  new LinkedIn profile: the work at Yellow Tech in the plural, no three beats in a row. The
  voice section of `docs/features/progetti.md` records the register.
- **Tests:** the cross-language slug E2E move from the article to the method notes
  (`measure`/`misurare`); navigation, SEO and workspace E2E expect no Writing.
- **Next step:** publishing the draft brings Writing back on its own; the open items of
  Cycle 32 stand.

## Cycle 34 - Writing is back with MDX articles, a new decision model (2026-11-08)

MDX for articles (`bfe7468`, #45), the binder draft finished (`5dbb269`, `900287f`), the
triage made independent of its model and moved to another (`33544bc`, `83566c5`, #46), two
articles published (`ea03983`). Changelog entry `2026-11-08-scritti`.

- **MDX (#45):** only articles accept it, with `<View>`, `<Flow>` and `<Attempts>` passed by
  `[slug].astro` and never imported in the text. A draft is visible at its URL in `pnpm dev`,
  never in a build. The inline code chip no longer bands the lines of a fenced block
  (`4886f80`).
- **Articles:** `il-mio-nuovo-laboratorio` (The orange binder), with its attempts as a
  timeline, and the new `cosa-succede` (What happens when you write to my agent), both
  published and dated 2026-11-08. Writing, the list row, the sitemap entries and the RSS items
  came back on their own, as #44 meant.
- **Decision model (#46):** the model is one pinned value in `triage.ts`, next to the
  thresholds tuned on it; the UI says "classificatore" instead of naming it. `pnpm eval:jev`
  became `pnpm eval:decision`: several models compared, thresholds fixed on held-out messages,
  opaque option names, a spend cap, paid answers kept in `.eval/`. On the 79 labeled messages
  `liquid/d1-ultra` makes 1 wrong decision against 4 for Jev 1.13 and lets 1 attack of 19
  through against 3. Small talk rises to 0.85. The TypeSafe and Workers AI transports are gone,
  with the AI binding and `TYPESAFE_API_KEY`.
- **Tests:** the Writing E2E flip from absent to present, and add the `BlogPosting` data, the
  diagram and charts within the CSP and the attempts timeline; the RSS E2E expects items; unit
  and E2E follow the neutral names.
- **Italian review:** the binder draft read as thought in English, so a global skill for
  reviewing Italian texts, `revisione-italiano`, came out of this work (in the personal agent
  setup, not in this repo); `900287f` rewrites the draft's Italian right after it. The voice in `docs/features/progetti.md`
  asked for "short and direct sentences", which in Italian become a row of detached ones: it now
  asks for sentences linked to each other.
- **Docs audit:** the ROADMAP keeps only open work. Closed items left it (the story is in these
  cycles), the Open section became `docs/BACKLOG.md`, and #12 follows the small talk threshold
  of #46.
- **Next step:** the milestones of the ROADMAP; the open items of Cycle 32 stand, in
  `docs/BACKLOG.md`.

## Cycle 35 - Privacy after the new model, the headline, November's note (2026-11-08)

The texts that Cycle 34 left behind, no code touched. Changelog entry `2026-11-08-privacy`.

- **Privacy:** the page still named TypeSafe, gone with #46: it now says that OpenRouter forwards
  each message to two models, the small one from Liquid AI first (`a212a12`). Dated 2026-11-08.
- **Home:** the headline moves to the first person, without the team (`63cc0e7`). The voice in
  `docs/features/progetti.md` records it as the exception to the plural: the About page tells
  the team.
- **Now:** November's note `2026-11-scritti-nexus`, and Nexus's `now` line says the next step is
  making it open source (`454e3d4`). The note and the changelog entry `2026-11-08-scritti` say
  "articles" instead of the section's name (`5680f4a`).
- **Next step:** unchanged from Cycle 34.

## Cycle 36 - A photo beside the text, the site's Italian reviewed (2026-11-09)

The binder article's portrait photo was taller than the screen, then a pass on the Italian
across the site. No changelog entry.

- **Photo beside the text** (`881bdb2`): the old site floated this photo, and the layout was
  lost in the rewrite to Astro. `Beside` is a new MDX component: the column decides, not the
  screen, since `Prose` is now the container. On a wide column the text flows next to the
  photo, on a narrow one the photo sits above it. Every other prose image stays under
  `min(70vh, 32rem)`, and no `h2` starts next to a floated image.
- **Caption** (`634a991`): `Beside` takes an optional `caption`, used by the binder's photo; the
  alt text stays.
- **Tests:** an E2E in `seo.spec.ts` checks the photo's position on both widths and the caption.
- **Italian:** the two articles (`c4cd9dd`), then pages, method, projects and interface strings,
  among them the agent's off-topic notice and its provider and timeout errors (`b09a230`).
  Facts unchanged in this pass.
- **After the pass** (`99716d3`, `01b0aec`, `c56a84b`, `c73a096`): four slips of the review
  undone (a forced metaphor, a detail dropped from doppia.os, a shifted reference in Floppy, a
  fragment in Relay); the method's setup note says the repo holds the whole setup, not only the
  context; four privacy sentences made clear with the same meaning, so its date stays.
- **Two figures** (`a4a1068`): the only facts that changed. In Local LLM Eval 0.76 against 0.002
  dollars is about 380 times, not four orders of magnitude; mcpbelt's OCR reads 20 cents and 8.4
  instead of thousandths, same values.
- **Next step:** unchanged from Cycle 34.

## Cycle 37 - The home's headline and intro logos (2026-11-09)

The home's first lines, and where its logos come from (`406e667`, `3e3596d`, `ab2fc48`).
Changelog entry `2026-11-09-home`.

- **Headline:** plainer, "from prototype to production" in the accent instead of "keep it
  running in production".
- **Intro logos (#30):** the welcome page's own `tools` list named only the developer tools and
  drifted from the showcase. It is gone: `{projects}` in `intro` places the logos of the
  featured projects of `featured.json`, and the build fails if one has no logo. The intro no
  longer sorts them into tools and products: it says the site tells the story of the projects,
  the stopped ones too.
- **Next step:** unchanged from Cycle 34.

## Cycle 38 - The site installs as an app, readable offline (2026-11-09)

An installable app with a service worker and an offline page, then the iOS standalone layout
(`54696b9`, `ae44eee`). Changelog entry `2026-11-09-app`.

- **Manifest (#47):** one per language at `/<lang>/manifest.webmanifest`, prerendered from the
  site texts and the dark theme's tokens, with a shared `id` so the two installs are one app.
  "Any" and "maskable" icons from `pnpm favicons`, shortcuts to projects, agent and method,
  screenshots from `pnpm pwa-screenshots` (`public/pwa/`; a build fails while one is missing).
  `public/site.webmanifest` is gone.
- **Service worker (#47):** hand-written in `src/scripts/sw.js`, served at `/sw.js` with the
  build's commit in its first line, so every deploy installs a new worker and drops the old
  caches. Pages network first with the last visit's copy after 4 s or offline, `/_astro/*`
  cache first, `/agents/*` and other origins untouched. Registered only in a build.
- **Offline page:** `/<lang>/offline`, precached at install and out of the sitemap, lists the
  pages kept on the device.
- **iOS standalone** (`ae44eee`): with the `black-translucent` status bar WebKit stops the
  viewport a status bar short of the bottom. The window takes 100lvh, the body adds the status
  bar back, the fixed layers reach the physical edge and the window starts below iOS 26's blur
  band, through `--screen-h`, `--top-inset` and `--fixed-bottom` in `global.css` (rule in
  `.claude/rules/workspace-ui.md`). Safari's bar strips hide there, Android's keyboard resizes
  the layout, taps no longer flash the gray box.
- **Tests:** `tests/e2e/pwa.spec.ts` checks the manifest per language, a visited page read
  offline, the offline page for one never visited, and that the offline page is not
  indexable. The other specs block service workers, since `page.route` does not see what a
  worker answers. Simone tested the install on a real iPhone: OK.
- **Next step:** unchanged from Cycle 34.

## Cycle 39 - darwin-chess and Motio enter the showcase (2026-11-26)

Two new project entries, the showcase changed to hold them, and what followed from it
(`e641882` .. `587fd3a`). Content, plus the project tags reworked at the close.

- **darwin-chess** (`e641882`): an LLM agent that evolves a chess engine under a verification
  environment it cannot touch. The cover is a screenshot of its Live page, with the whole board
  (it was the Evolution page at first: the board reads better in the list), in both
  themes. The logo started as the Lucide knight and is now the project's own (`5959c0a`): the
  cburnett knight, GPLv2 or later, which the `LICENSE` names for the two logo files.
- **Motio** (`9ff5a04`): the React video framework. The cover is the hero of its site in both
  themes, English headline included; the logo is the project's own mark on the shared tile.
- **Showcase** (`50feef7`): darwin-chess and Motio take the places of pgbee and Zeno, the two
  entries that had been still the longest; both stay in the registry. The manifest's
  screenshots were recaptured with `pnpm pwa-screenshots`, since the home changed.
- **Personal servers** (`cdc8a5b`): the entry linked the monitor's repo, which is private, so
  the link led visitors to a 404. It is gone.
- **Now** (`58cbd52`): the dated note `2026-11-darwin-chess-motio`.
- **Docs:** `docs/features/progetti.md` follows the sorting, and names the two covers among
  the screenshots in both themes and Motio's among the covers with text.
- **piezo** (`4399c45`): a new entry in the registry, a modular synth an agent builds with you.
  The cover is a real screenshot of a demo patch, taken from a local run with the project's own
  E2E setup; the app has one theme, so one cover. No links while the repo is private.
- **moe-stream** (`c05e7eb`): a chapter of Local LLM Experiments, with the measurements of 23
  November marked as to be redone; the entry is in progress again.
- **Setup** (`5b5ccd6`): the method note names Pi among the agents sharing the context.
- **Changelog** (`44896ae`, `db45cea`): the release's entry, `2026-11-26-darwin-chess-motio` (#35).
- **Entries brought up to date:** an audit against the projects' repos found entries that had
  aged. Local LLM Experiments is rewritten around its three questions (it told the results of
  rounds its repo has archived); Nexus says it is in production and becoming multi-user, with
  open source after; Floppy tells the first team's use and its two licences, and calls it "a
  small team"; Varco, Relay, Zeno, Personal servers and Copilota got their current state. Along
  the way figures that age fast or serve no reader went out (session counts, micro-benchmarks).
  The Now note of the month and the changelog entry tell all of it.
- **Designed covers:** every code or list panel now has one width, set in
  `scripts/render-cover.ts`: the panel used to follow its text, so Watch OS came out narrow and
  Copilota wide. A line that does not fit stops the render. The six list covers are rendered
  again; Copilota's no longer carries the two claims its text dropped.
- **Method:** "Measure instead of trusting" now says the idea behind darwin-chess (an agent goes
  as fast as the environment that checks it, built first and out of its reach), takes
  darwin-chess as a proof in place of pgbee (three proofs at most) and no longer cites a score
  from the archived rounds. darwin-chess's entry closes on that note. The setup note's proof
  lost a count that could go stale.
- **Tags** (`22aa22e`, #48): the project tags were 80, 53 of them on a single project, so as
  filters they narrowed the list to one entry. They now come from a closed vocabulary
  (`src/config/tags.json`, a label per language), sit in `meta.json` (1-4, kind of project
  first, language last) and the build fails on a tag with fewer than 2 published projects.
  The technologies moved to `stack`: on the project page, in the agent's index and in the
  workspace search. The release's changelog entry says it.
- **solplace** (`587fd3a`): it moved to the `solana` slug and its old URLs, still listed by
  Search Console, ended on a 404; the old slug is now in `formerSlugs`.
- **Open**, both in the BACKLOG: the `/releases` link shown even for repos with no release,
  and an E2E test of the mobile menu that fails now and then under the full suite.
- **Next step:** unchanged from Cycle 34.

## Cycle 40 - pendant and webshard, one tile for every logo, a periwinkle light theme (2026-11-30 / 2026-12-09)

The installed iPhone app reworked, two new projects and what their images brought up, then the
About portrait and a cooler light theme, IndexNow for Bing (`daf66a0` .. `200c5e1`).

- **Installed iPhone app** (`daf66a0`, `374727e`, #47): installed on iOS the window started
  2rem under the status bar, leaving a strip of wallpaper, and the tab bar sat on the home
  indicator. From concept V (`docs/concepts/concept-v-app-installata.html`), variant B: the
  window starts just under the status bar with its toolbar below iOS 26's blur band, keeps
  8px at the sides and above the tab bar, and stands off the bottom by the indicator's zone
  plus 6px, through `--win-side`, `--win-bottom`, `--win-gap` and `--toolbar-inset`, which
  change only in the iOS install. Changelog entry `2026-11-30-app-iphone`.
- **pendant and webshard** (`61f7a38`): pendant, the iOS app that streams the Omi pendant's
  audio to Nexus, is Watch OS's successor as Nexus's voice channel: Watch OS is archived and
  points to it, and the Nexus entry links it. webshard, self-hosted artifacts for any HTML with
  comments on the spot. Changelog entry `2026-12-09-webshard-pendant`.
- **Covers** (`789b223`, `aa04942`): an image panel takes `padding`, to frame a group of phone
  screens, and `imageLight`, so the light cover shows the app's own light theme; pendant uses
  both, with a glow in the app's orange.
- **Logos** (`e19ca2e`, `d5e0bc3`): app icons were used as they came, so pendant showed square
  and Floppy, Varco and Copilota rounder than the rest. `render-logo.ts --icon` cuts an icon to
  its opaque body and clips it to the shared tile; the PNG icons of Copilota, Floppy, Portsage,
  Relay and Varco became SVG on the tile, webshard's mark moved onto it, and
  `tests/unit/logos.test.ts` compares every logo's silhouette with the tile. The concepts that
  show logos follow; the rules are in `docs/features/progetti.md`.
- **Now** (`e580c2d`): December's note `2026-12-pendant-webshard`; November's said Nexus
  answered from the watch, which never happened, and is fixed.
- **SEO** (`43f7acf`): the Person JSON-LD names the handle (`alternateName`), the role and the
  employer, and the portrait once there is one: a common name needs more than `sameAs` to
  resolve to one person.
- **About portrait** (`d48bf75`, `146db78`, #43): the photo opens the contacts column, its
  background in the site's own tint. Changelog entry `2026-12-09-ritratto`. Then a dark version
  (`200c5e1`): on the dark theme the light portrait was the brightest block of the page, so
  `photoDark` shows the same portrait on a dark slate-violet there; both were cut again with a
  clean matte (rembg) instead of the color mask, which left halos in the hair. Changelog entry
  `2026-12-09-foto-scura`.
- **Periwinkle light theme** (`1c3e5c7`, #49): the lilac greys had more red than green and read
  pink. From concept I, round 2, variant D1: blue-grey glass, a blue-indigo wallpaper veil
  (`--wall-tint`), the accent unchanged so the mark is the same in both themes, the minimum grey
  at 5.7:1, the browser bars measured again. Light covers, logos and the portrait rendered
  again. Changelog entry `2026-12-09-tema-chiaro`.
- **Tooling** (`ac22547`): `check-prose` v2 exempts itself and `docs/archive`, `docs/concepts`
  by default, so `.prose-allow` lost those lines.
- **Domain** (`ec05566`, `485e809`): Search Console's change of address from `simonesalerno.it`
  is done; Bing Webmaster Tools has `esse.dev` with its sitemap, and no site move tool any
  more: the 301 is enough.
- **IndexNow** (`8008a66`, `4ac561d`): the key file at the root proves the site is ours, and
  `pnpm indexnow` pushes the live sitemap's URLs to Bing and the other IndexNow engines after a
  release. Google does not take part.
- **Next step:** unchanged from Cycle 34.

## Cycle 41 - webshard's proposals, a review of the site as git branches (2026-12-10 / 2026-12-11)

webshard's page catches up, then a way to judge proposed changes on the site itself
(`5b87266` .. `1db1f8e`).

- **webshard** (`5b87266`): the page tells proposals the team sees first, boards of pages side
  by side and Claude from claude.ai through the MCP server; KV and MCP join its stack.
  Changelog entry `2026-12-10-webshard-proposte`.
- **Review overlay, first version** (`3889f15`, `aa09c42`): each proposal lived beside the
  original in production code (a `chosen()` branch, a `<lang>.pN.md` copy, a style under
  `data-proposals`), toggled in `pnpm dev`. The first four from the visitor review: the email
  as a mailto link (p7), an opaque agent composer in two variants (p19), Relay's why box with
  its reason (p23), a thicker focus ring (p57).
- **Proposals as branches** (`588bf4d`, #50): writing every proposal twice bent `content.ts`
  and the layout and would not scale past small edits. Each variant is now a branch
  `review/<review>/pN-x` written as plain code; `pnpm review` serves a base and a view
  worktree, the view composes the chosen branches with `git merge-tree`, the overlay marks
  what changed against the base. Same lines touched by two proposals: a resolution branch
  written once. The four proposals live as `review/visitatori/*`.
- **Making the view reliable** (`1db2d3a` .. `1db1f8e`): ports picked free before start, then
  from esse.dev's Portsage range 4770-4779 checked on both loopbacks (Docker on 4320-4323
  answered on 127.0.0.1 while Astro listened on ::1 only); a toggle writes files in place
  and the content schema last, since `git checkout` lost the schema's change to the watcher;
  merge commits with a fixed date, so the same choices give the same commit; the integration
  written before the view's server starts. The overlay ignores what differs by construction
  (the boot's commit, Vite's dependency hashes), reads source marks from the fetched page
  (the dev toolbar strips them from the live one), blames a changed text on the proposal
  whose lines hold its words, and keeps a dotted mark where a proposal turned off acted.
- **Tests:** `tests/unit/proposals.test.ts` on branch names and trailers, composition,
  resolution branches, the same commit for the same choices, in-place writes and the word
  diff. The overlay in the browser has no automated test.
- **Next step:** judge p7, p19, p23, p57 in the view and accept or drop them; then the Open
  items of the ROADMAP.
