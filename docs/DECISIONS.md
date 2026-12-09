# Decisions

Decisions that bind the future and had a real alternative that was rejected. Numbered
entries, citable as `#N`; status: `proposed`, `active`, `superseded by #M`,
`absorbed into <doc>`. What was done lives in `docs/CYCLES.md`.

The basic structural choices (JSON content with no DB, hand-rolled i18n, derived slug
map, OG at build time) are explained in `docs/ARCHITECTURE.md`; those on the visual
identity of the paused restyle (palette, font, hero, discarded pixel art) in
`docs/archive/RESTYLE.md`; the current style is #15.

The entries no longer active (superseded or suspended with the return to the base style
and the rewrite in Astro) are in `docs/decisions-archive.md`, with the same numbering.

## #1 - No remote CI, local quality gate

**Status:** active (Cycle 2, M6)

Deploy starts from Cloudflare Workers Builds on push. A GitHub Action had been added and
then removed: it would only have been informative and disconnected from the deploy. The
gate is `pnpm lint && pnpm check && pnpm build && pnpm test:ci` locally, always before a
push. Rejected: GitHub CI as the gate (it does not block the deploy, double source of
truth).

## #2 - Heuristic token estimate, no real tokenizer

**Status:** active (Cycles 5-6)

Tokens estimated from characters/divisor per language (~4 EN, ~3.5 IT), labeled "~",
code blocks counted only in tokens. A real tokenizer rejected: exact for a single model
(for Claude there is no public offline one) and the weight on the Worker bundle or the
move to build time, disproportionate for a decorative label.

## #3 - Home showcase from a config file, not from flags in the meta

**Status:** active (Cycle 7)

Selection and order of the showcase live in `src/config/featured.json`, validated at
build (existing ids, max 6). Rejected: a `featured` boolean in the `meta.json` files (it
gives no order) and a scattered `featured_rank` (fragile). The showcase orders the
projects in the workspace list and gives the home its lead project; the registry stays
neutral, ordered by date and filterable.

## #10 - Static Astro, Worker only for language and redirects

**Status:** active (Cycle 11)

The site is content, not an application: every page is prerendered and the Worker runs
only for the root (language from `Accept-Language`) and for a catch-all that makes a
single redirect to the canonical URL or answers 404. The redirect is permanent (301, a 302
until Cycle 28): its target depends only on the path, and old URLs, those of
`simonesalerno.it` included, must pass their ranking to the canonical. Each item is a
shared `meta.json` plus one Markdown per language, in two content collections joined by
`src/lib/content.ts`. Rejected: SSR of every page as in SvelteKit (compute and latency
for pages that do not change), Astro's i18n (it does not translate segments or slugs),
one JSON per language with the shared fields duplicated (drift between languages), the
body as JSON blocks (unreadable to write and in diffs). Since Cycle 14 the Worker also
routes `/agents/site-agent/*` to the agent's Durable Object (#11); the pages all stay
static.

## #11 - Site agent: the Agents SDK's PiHarness, models from OpenRouter

**Status:** active (decided in Cycle 13, confirmed by the trial in Cycle 14)

The agent runs on the server, never in the browser, in a Durable Object per visitor that
hosts pi-durable with `PiHarness` (`agents/harness/pi`, beta): conversation and resume
after a suspension are pi's, the Durable Object gives storage and wake-up. Models go
through OpenRouter (`src/agent/models.ts`): `glm-5.3-flash` on the fastest providers in
order (BaseTen, Fireworks, Parasail), with automatic fallback to the next. With Workers
AI the same question took about 40 s, with OpenRouter about 7. The interface is a Svelte
island with `AgentClient`. Rejected: Workers AI and AI Gateway (reduced catalog,
sometimes late, no choice of provider, credits needed anyway for third-party models),
Cerebras direct (today it serves only two models), pi-agent-core wired by hand (it
rewrote the durability of `PiHarness`), pi-server and pi-client (experimental), React
with assistant-ui (generic look, AI SDK format).

## #12 - Agent limits in real cost, with a triage in front

**Status:** active (Cycle 14)

Each visitor has a daily budget in dollars and the site a global cap
(`src/agent/budget.ts`, `Ledger` Durable Object): the real cost of each answer,
computed by pi-ai, is deducted, not the number of messages. Before the model, a decision
model (Jev by TypeSafe until #46) classifies intent, weight and language in under a second: off-topic and abuse
stop there. It stops when the probability of being off-topic (off-topic plus abuse)
reaches 0.65, or that of abuse 0.5: thresholds fixed on the labeled messages
(`pnpm eval:decision`). Since Cycle 19 the `chat` intent (greetings, jokes, questions about
the agent) goes to the model and is not off-topic; the short answer with no tools
triggers only with `chat` at least 0.85 (0.7 until #46), because a real question read half as chat must
search the site. Since Cycle 28 a question about the credits left is `chat` too, and
`get_budget` is the one tool the short mode allows. If the model does not answer the request
goes through: the cap in real cost remains the guarantee. It goes through OpenRouter with the
same key as the agent's model.
Rejected: a fixed number of messages per visitor (rigid, ignores how much a question
costs), triage alone without a cap (a classification can be fooled), chat stopped as
off-topic (a greeting received a curt notice). The budget per visitor is 10 cents a day
(it was 5: 3 questions with `delegate` were enough). In the page it is counted in
credits (1 credit = 0.01 cents, 1,000 a day) and the counter appears only below 30%:
visitors must not feel measured. Tokens and credits of each answer stay visible, the
cost in dollars in the tooltip.

## #13 - Code tools from the GitHub API, pages as cards

**Status:** active (Cycle 15)

The repo tools read GitHub's REST API (`src/agent/github.ts`): no workspace to keep,
calls of tens of milliseconds, read-only. The repo is a closed-value parameter (the
`repo` of the published projects plus the site's), and the code checks it again before
calling GitHub. The text of the repos is data, not instruction: the prompt says so, and
the tools have no effects to exploit. `GITHUB_TOKEN` is optional: without it, 60
requests an hour per IP and search only in file names. `show_page` shows a card instead
of opening the page: the site has no client-side router, and navigating would close the
conversation while the agent is answering. Rejected for now: `@cloudflare/computer` (it
clones the repos, really needed only to run code: to be reconsidered with `run_code`),
an `open_page` that navigates by itself.

## #14 - Demo tools: Code Mode in JavaScript, pi sub-agents, human-only sending

**Status:** active (Cycle 16)

`render` receives data and never HTML: the CSP blocks inline styles and scripts, and
model HTML would have to be sanitized. `run_code` uses Cloudflare's Code Mode in
JavaScript: Dynamic Workers accept Python too, but Cloudflare itself advises against it
for code generated on the fly (startup in the order of seconds against milliseconds),
and Code Mode exposes the other tools as typed APIs only in TypeScript. `delegate`
follows the sub-agent scheme of the pi-durable README (conversations owned by the call),
with only the read-only tools. `draft_message` does not send: the model writes the draft,
the visitor corrects it and sends it after Turnstile, and the server accepts only drafts
born from an agent call in the same conversation. Recipient in a secret, because the repo
is public. Each child of `delegate` has a cap of 12,000 tokens, with a pi extension
selected only on the children: once at the cap they answer with what they have. On the
comparison of three repos the cost dropped from about 140 to 93 credits and the time from
50 to 29 s. Rejected: Python for `run_code`, a send decided by the model, a destination
address written in `wrangler.jsonc`. Also rejected: removing tools based on the weight
estimated by the triage: the weight has never been measured against the real cost, and a
mistake would take `delegate` away from the questions that deserve it.

## #15 - Style from concept B: lavender, green only for live states, CRT veil

**Status:** active (Cycle 17); the mobile drawer superseded by #31

Chosen with Simone on `docs/concepts/concept-b-stile.html`, which tuned palette, mono,
CRT effect and frame live. Lavender accent on a slightly cold black (palette G); a
phosphor green as second color with a single job, live or successful states, never on
running text. Departure Mono for all the interface mono, Geist Mono for code. CRT veil
(glow, fringe, lines, vignette) set only by the `--crt-*` variables. On a wide screen
list and content are two cards in a window; since Cycle 18 the window is there on mobile
too, with the pane only and the list in a drawer (before it was flush). The page change
is instant: the view transition looked like a site loading and slowed down the keyboard.
Rejected: the concept's other palettes (mint, purple, ultraviolet, amber, cyberpunk),
the other pixel monos (Geist Pixel, VT323, Doto and the others), the flat frame or the
window alone, the fade between pages.

## #16 - Glass from concept C: continuous veil, only the innermost glass blurs

**Status:** active (Cycle 19)

Chosen with Simone, variant B of `docs/concepts/concept-c-vetro.html`: the window on a
colored background, frame, list, pane, agent field and menus of glass (`glass`, values in
`--glass-*`), the top bar flat. The wallpaper is a continuous diagonal veil (`--wall`):
separate glows became blotches through the glass. No white veil on the glass, which turns
grey; `surface` and `hover` are light veils, not solid greys; a text color is measured on
the glass, not on black. In Chromium a blurring glass inside another stops blurring: the
frame has only the border, the pane blurs from a layer (`data-pane-glass`) behind the
content instead of from the pane itself. Rejected: white veil, separate glows, glass top
bar (Simone did not want it), the refraction of variant C (Chromium only), blur on every
level.

## #17 - Agent limits per IP too, with a daily fingerprint

**Status:** active (Cycle 19)

The visitor id is chosen by the browser, so its cap (#12) is bypassed by changing it.
Each IP has a burst of 10 messages a minute (Workers Rate Limiting, binding
`AGENT_RATE`), checked before the triage, which is paid for even on the messages then stopped,
and a budget of 50 cents a day in the `Ledger` (`IP_DAILY_USD`): five visitors, because
offices and mobile networks put many people behind one address. The key is a SHA-256
fingerprint of day and IP: the address is not stored, and fingerprints of different days
are not linked. Rejected: the per-visitor cap alone (bypassable), the IP in clear, a
per-IP cap equal to a visitor's (it would cut shared networks).

## #18 - No allowlist of external links in the answers, for now

**Status:** active (Cycle 19)

The agent's answers can contain links to any domain, unfiltered. A malicious link in the
answer is useful to someone who can have the agent read a text of their own and then show
the answer to someone else: today the agent reads only the site and Simone's repos, and
the conversation is seen only by whoever wrote it. Rejected for now: a domain allowlist
in the transcript renderer (complexity and useful links cut, with no risk to cover). To
be reviewed when conversations become shareable or the agent reads third-party content
(URL fetch, repos not Simone's).

## #19 - OG in the terminal style, favicon with the cursor alone

**Status:** active (Cycle 20); the favicon superseded by #26

From concept D (`docs/concepts/concept-d-og.html`). The sharing images are direction B:
the command that opens the page (`whoami`, `ls progetti`, `cat progetti/relay.md`), the
big title with the lavender cursor, the excerpt, metadata and domain in Departure Mono,
light CRT lines. Generated at build as static PNGs (satori and resvg in the Node
prerender): nothing runs on the Worker. Rejected: A, the miniature window (too many
details that get lost at preview size), and C, the typographic one (clean but detached
from the site). The favicon is the logo cursor with a glow: rejected the "e" (the initial
of the domain, with no reason), the "s" (the name of the letter, but a letter remains a
common choice), the tilde of the path and the laboratory hat. The files are generated
with `pnpm favicons`.

## #20 - A project's earlier iterations as data, in the text per language

**Status:** active (Cycle 21)

An entry also tells the attempts that preceded it (`docs/features/progetti.md`), and
keeps them as data: `previously: [{ name, year, note }]` in the frontmatter of
`<lang>.md`, shown as "Before this", passed to the agent's index and searchable by name.
It lives in the text and not in `meta.json`, against the initial plan and the "facts in
the meta" rule, because the note is prose to translate; name and year are facts, and
`src/lib/content.ts` fails the build if they diverge between languages. Rejected:
`meta.json` with the note in every language (prose outside its file), the iterations only
in the body (neither searchable nor visible to the agent as a list), an entry for each
attempt (many items of a few commits instead of a family).

## #21 - In a public repo, a reserved project is deleted, not unpublished

**Status:** active (Cycle 23)

The repo is public and the agent reads its docs, so `published: false` hides a project
from the site but not from anyone reading the files. A project that must not be named
(unpublished crypto experiments, work that depends on third parties, internal mockups) is
deleted from the working tree; git history keeps it if it comes back. A project that is
only out of the portfolio still goes to `published: false`, as #6 said. Rejected:
`published: false` for everything (the name stays readable), rewriting history (the repo
is already public and cloned, a rewrite removes nothing).

## #22 - Every project page opens with a cover, and every project has a logo

**Status:** active (Cycle 23)

The page opens with a 21:9 cover (16:9 on mobile) and the logo rises over its bottom edge,
from concept F, variant B. The cover is a real screenshot from demo data, a designed mockup
rendered by `scripts/render-cover.ts`, or a generated one (accent veil and Lucide icon), so
no page opens on a hole. A project's own logo when it has one, otherwise a designed tile
from `scripts/render-logo.ts`; in the list it takes the LED's place, with the LED on its
corner so the status stays. Files sit in the project's folder and go through `image()`, so a
wrong path fails the build. A logo is content, not a UI icon, so it does not break "icons
only Lucide". No text in a cover: the name, tagline and command drawn into a mockup repeated
the heading and excerpt below it and stayed in English on the Italian pages, so a designed
cover is a single centered panel. Rejected: logos of the technologies (a wall of badges,
colors against the lavender), the cover only where a screenshot exists (half the pages would
open bare), screenshots in the side column (variant C, the page loses its opening).

## #23 - Agent conversations expire after 90 days, the privacy notice names categories

**Status:** active (Cycle 24)

A visitor's conversation is kept 90 days from the last message (`RETENTION_DAYS` in
`src/agent/retention.ts`), then a Lifecycle job empties the whole object: transcript, drafts,
spend. "Nuova conversazione" restarts the context and does not delete. The privacy notice
states the same number: changing one means changing the other. The notice names categories
(an AI model, providers in the United States, a server in the EU), not the model, the
providers, the server's location or the storage keys, which change with the code and would
make the page go stale silently. Umami is cookieless, so no consent banner. Rejected: the
notice listing those details.

## #24 - Agent states and error pages from concept G

**Status:** active (Cycle 25)

The agent page shows the phase of the work in a single status line under the answer, read
from the state the client already has (`phaseOf` in `src/agent/phase.ts`): a new state is
derived there, not added as a server event. The phase decodes from block glyphs (variant B);
the streamed words glow in the accent and cool down. Errors are shown by kind in the
visitor's language, the raw text only under "details", since pi's and the providers' wording
is not a contract. The 404 and the 500 are one family, the number as a disturbed CRT signal:
the 404 suggests the closest pages, the search and the agent; the 500 fills the digits with
noise and shows only the request id. With reduced motion they follow #25, and no new
blinking cursor. Rejected: a rotating quadrant (A) or an oscilloscope trace (C)
for the phase, a terminal-style 404 (A), a 500 identical to the 404 (A) or losing vertical
hold (C), a plainer 500 (too far from the 404).

## #25 - Reduced motion removes displacement, not feedback

**Status:** active (Cycle 25)

`prefers-reduced-motion` is respected, but it stops what moves through space, not every
animation. Whoever turns it on may have vestibular disorders, migraine or attention
issues, and what hurts is displacement: things that jump, slide, rotate, scale or shake.
Color, opacity, strokes that draw themselves and text that changes in place carry none, so
they keep running: phosphor, LEDs, the logo's caret (under 3 Hz), the decoding labels, the
hover colors, the redrawn strokes of the icons. What translates, rotates or scales gets an
equivalent that stays put: an icon's gesture becomes a glow in the accent (the bot's eyes
blink by opacity, the LED's ring lights up without widening), the error number keeps its
fringe but still, the 500's snow stops, the mobile menu fades instead of sliding, smooth
scrolling becomes instant. Rules in the `prefers-reduced-motion` block of `global.css` and
the `motion-safe:` variant in components; checked by `tests/e2e/motion.spec.ts`. A new
animation picks its side there. Rejected: the global `animation: none; transition: none`
it replaced (the site got poorer for no reason and anyone with the setting on, often just
to calm the OS, lost details without knowing), ignoring the preference, a switch in the
site to override it (machinery, and the OS setting is where the visitor already said it).

## #26 - Favicon with the tilde of Departure Mono

**Status:** active (Cycle 25)

The favicon becomes the `~` of the site's root, as in the breadcrumb ("~ / agente"), in
place of the logo cursor that #19 chose: the cursor already lives in the logo next to the
tab, the tilde says where you are. Same style: lavender with a glow on the dark tile. The
glyph is Departure Mono's own (5x3 pixels), drawn with cells of 4 units on the 32 grid, so
at 16 px each cell is exactly 2x2 pixels and the mark stays sharp, like the cursor was. From
concept H (`docs/concepts/concept-h-favicon.html`), variant A. Rejected: a smooth hand-drawn
tilde (B, reads better at 16 px but leaves the logo's pixel language) and Geist Mono's glyph
(C, heavy, with drop-shaped ends). Generated by `scripts/generate-favicons.ts`.

## #27 - A light theme, chosen by the system or by a toggle

**Status:** active (Cycle 26); its lilac palette replaced by #49

The site gets a light theme: the same lab by day, at dusk. A muted violet wallpaper, the
glass a lilac grey and never white, ink almost black with a violet cast, the accent down to
`#5f40d6` and the minimum text grey to `#57526a` (4.7:1 where the glass is lightest,
measured), `live` to `#179a4c`. From concept I (`docs/concepts/concept-i-chiaro.html`),
variant C: the first version, white glass on lavender paper (X), read as too white, the
violet only in the wallpaper; rejected all lilac (A, list and pane one tone) and violet
structure with a white pane (B). The dark theme gets more light in the same cycle, from
concept K (`docs/concepts/concept-k-scuro.html`), variant A: the surfaces stay, the desk
goes to `#0a0912` and the wallpaper's veil and point of light double (`--wall` 0.44,
`--wall-light` 0.32), so the glass shows more violet; the minimum grey still holds 4.67:1
where the light is strongest. Rejected: lifting the surfaces too, toward violet (B) or
graphite (C). The Turnstile widget takes the site's theme when it is drawn. The CRT veil
stays and turns into print: dark scan lines, a lighter vignette, a thinner glow, the error
number's fringe in `multiply` instead of `screen`. The dark values stay the tokens' own in
`@theme`; the light ones override them under `:root[data-theme='light']`, and the white and
black that were written by hand (grid, scan lines, glass edge, vignette, LED, covers) now go
through variables (`--veil-rgb`, `--shade-rgb`, `--glass-edge`...), so the dark theme did
not move.

The theme follows the system until the visitor picks one with the toggle in the toolbar,
next to the languages; a pick equal to the system's is not saved, so the site goes back to
following it. `data-theme` is set before the first paint by `src/scripts/theme-init.js`, inline
in the head, or a light screen would flash dark: Astro does not hash inline scripts, so
`astro.config.mjs` computes the hash from the same file. The toggle's sun and moon are drawn
in pixels (`ui/PixelIcon.astro`): 1 px cells on a 15 grid, the grain of Departure Mono next to
them, filled, the moon from two clean pixel circles (concept J, variant B; the first version,
2 px cells on a 9 grid, was coarser than the text and stepped unevenly), the logic of the
favicon (#26): the one exception to "icons only Lucide", so that the toggle
reads as part of the toolbar's mono rather than as one more line icon. On hover the sun's rays take
turns and the moon's star twinkles, by opacity, so with reduced motion too (#25). Rejected:
only `prefers-color-scheme` (no way to pick on a shared screen), a three-state toggle with
"system" (one more state to explain for a choice the two-state one already undoes),
`light-dark()` on every token (it does not cover the channel variables like `--veil-rgb`).

## #28 - Project images in both themes, from the render scripts

**Status:** active (Cycle 26)

The logos made by `scripts/render-logo.ts` and the designed covers made by
`scripts/render-cover.ts` come in two: the dark one and a `-light` one, declared in
`meta.json` as `logoLight` and `cover.srcLight`; the page shows the one of the theme. The
light logo is a light tile tinted with the bright accent, stronger than the dark one, with a
hairline; the glyph on it in the accent darkened to the lightness of the site's light accent
(`scripts/light-accent.ts`, OKLCH, hue kept); a mark stays as it is. The light cover puts
the same panel, almost white, on a mid lavender ground a step under the glass, with the
darkened accent: the first version, panel and ground both near the glass's tone, stood
1.01:1 against the pane and melted into it, the tiles too. Both scripts always write both,
and `render-logo.ts --light` reads an existing logo back from its SVG, since the arguments
it was made with are not kept. When a cover has two variants both load lazily, so only the
shown one is fetched (an eager image hidden by CSS is fetched all the same), at the cost of
starting after layout. Not in two: the app icons that are already a tile (Relay, Copilota,
Portsage), which are the apps' own, the screenshots, which are the real interface, and the
OG images, which are seen outside the site. The generated cover follows the tokens already.

## #29 - The agent learns how a draft's sending went

**Status:** active (Cycle 27)

After the visitor sends, or fails to send, a `draft_message` draft, the server writes an
entry (`app.draft-delivery`) into the conversation with a note for the model: from the site,
not from the visitor, with the outcome and our own error message, never the draft's text.
pi-durable appends it without a run, so it costs nothing; the model reads it on its next
turn and answers "was it sent?" right. The page drops the kind in `projectEntry`, or the note
would read as the visitor speaking. Rejected: a tool that waits for the click (the
conversation would stay busy and queue every new question), and an answer from the agent
right after each send (a model call that repeats the page's "sent").

## #30 - The home from concept L: what Simone does at the center, three start cards

**Status:** active (Cycle 27)

From concept L (`docs/concepts/concept-l-home.html`), variant G. The name goes down to a
status line and stays the h1; the largest line is what Simone does and for whom, with one
part in the accent. The introduction under it carries the logos of the projects it names,
inline. "Where to start" is three equal cards: the agent with its first question, the lead
project on its cover, the method with a quote from its notes. The text lives in the
welcome page's frontmatter (`headline`, `intro` with `{projects}`) and the quote in
the note's (`quote`, in every language or none), because the components compose them with
the logos and the accent, which Markdown cannot. The logos are the featured projects of
`featured.json`, not a list of their own: a separate `tools` list named only the developer
tools and drifted from the showcase (Cycle 37). The build checks that every featured project
has a logo. Rejected: the big name of before (X), a manifesto with a
pipeline (A), a terminal with a command palette (B), the name on two lines (C), a "now"
strip with a bento (D), questions as the main piece (E), the mono name after `whoami` (F).

## #31 - On phones a tab bar with the agent at the center, the list as a sheet from below

**Status:** active (Cycle 27)

From concept M (`docs/concepts/concept-m-nav-mobile.html`), variant C. Under the pane a tab
bar (`TabBar.astro`): Home, Projects, the agent raised in a lavender circle at the center,
Method, Menu. Menu opens the whole list as a sheet that rises from below up to the bar,
which stays usable and turns Menu into an X; only the handle drags it, since the list
scrolls. The toolbar loses the index button and the magnifier, the search sits at the top
of the sheet. The bar is a card of its own outside the pane, so no blurring glass sits
inside another (#16). A tap plays the gesture the desktop list makes on hover; with
reduced motion it glows and the sheet fades (#25). It replaces the drawer from the left
of #15, where the main places stayed out of sight until it opened. Rejected: the bar without the
raised agent (A) and a floating pill that hides on scroll (B).

## #32 - The sitemap styled with CSS built from the tokens, not XSLT

**Status:** active (Cycle 28)

Opened in a browser, `sitemap.xml` reads as a page: an `xml-stylesheet` instruction points
to `/sitemap.css`, a prerendered endpoint (`src/pages/sitemap.css.ts`) that reads the color
tokens of both themes out of `global.css` (`src/lib/css-tokens.ts`) and Departure Mono's URL
from the Fonts API. A renamed token fails the build instead of drifting. Rejected: XSLT,
the usual way, which Chrome removes from stable on 2026-11-17; colors and font copied into
a static file (they would drift from the themes).

## #33 - `delegate` in the background: the visitor talks while the sub-agents work

**Status:** active (Cycle 29)

The sub-agents of #14 kept the main agent's turn open until all of them answered, so the
visitor could only wait. Now they follow pi-durable's persistent scheme (example 23): the
children belong to a background anchor, a reporter task per child brings the findings
back as a message that starts a new turn, and the call returns at once. One child is
allowed (the minimum was 2): a long task alone now has a reason, the background. The cost
stays bounded by the per-child cap of #14, the worst case of each child held back from
the budget while it works, and at most 3 at work at once; a report with no credits left
does not start a turn. A child is read-only for the visitor (watch and stop), so its cost
has one path. Measured in preview: one child on a file, main answer in 7 s, report in
14 s, about 15 credits for the child. Rejected: children owned by the call (#14, the turn
stays open), one report for all the children (with one child it is the same, with three it
hides the first findings), a stopped child that starts a turn (it costs for nothing: a note
is enough), letting the visitor write to a child (a second budget path).

## #34 - The sub-agents on the field, their transcript in a sheet

**Status:** active (Cycle 29)

From concept N (`docs/concepts/concept-n-subagenti.html`), variant B. The sub-agents of #33
sit as chips on the glass panel of the field, with their state; a chip, or a row of the
`delegate` card, opens the child's transcript live in a sheet above the field, on a socket
of its own on the child's session (read-only, Stop sends `abort`). The field stays usable
under the sheet: the visitor watches a sub-agent and talks to the agent at once. A report
reads as its own line ("sotto-agente 2 · <title>", numbered in the order the conversation
started them, not by id) with the findings folded, never as the visitor's message. Sheet and panel are two glasses side by side in the anchored block, not
one inside the other (#16). Rejected: tabs that swap the whole conversation (A, watching
stops the talking) and a live `delegate` card in the thread (C, it scrolls away, on phones
first). Open: on phones chips and field leave the sheet about half the screen.

## #35 - A changelog written by hand, for visitors

**Status:** active

The site has a changelog page (`/en/changelog`, `/it/modifiche`, linked in the status line
next to privacy): a `changelog` collection, one entry per release with `date`, `area`
(site, agent, projects, writing) and a title and one to three sentences per language. It
says what changes for whoever visits; the commits and `docs/CYCLES.md` stay the technical
record. The agent finds the entries in its index. Rejected: generating it from the commits
(English only, one line per commit, written for whoever reads the code) and a
`CHANGELOG.md` in the repo (visitors never see it). The cost is a rule: a change a visitor
notices brings its entry in the same push.

## #36 - Sub-agents do not talk to each other

**Status:** active

Tried as a spike and kept off main: branch `spike/subagent-tell` (`b531e2e`), a `tell` tool
for the children of one `delegate` call, one message per child to a sibling still at work,
placed as a steer. Measured in preview on the site's model: in 9 ordinary questions (15
children, 6 runs with two) no child called it; when the visitor asked for it, 3 calls in 5
runs and one message delivered. Children finish in 10-15 s, so the message lands after the
sibling wrote its findings: it starts one more turn, and that reply, being the last text,
replaces the findings in the report. Rejected for now: shipping it as a demo that never
fires. Worth another look only with longer-lived children (a higher cap for tasks that
depend on each other) and a late message turned into a note that leaves the report alone;
the other route is the main agent forwarding a report to the siblings still at work.

## #37 - A boot like a computer's, on the first visit and on new releases

**Status:** active

Chosen with Simone on `docs/concepts/concept-o-avvio.html`, variant D with D1. The first
visit boots the site in full (about 6 s of log, slow enough to read as it runs): a BIOS
line with the build, a memory test that counts the collections, theme and language as
detected, systemd `[ OK ]` lines with the site's real parts (collections, CSP, fonts, which
the spinner really waits for, CRT veil, agent model) and `esse.dev login: guest` typed by
hand. Then the screen goes off on the interface as a skeleton (frames, glass and cards in
place, texts as bars the shape of their lines, no icons or images) whose pieces load in
reading order, list and pane side by side, a few at a time with an occasional stall, each
text glowing as it lands and images sharpening from a blur, each a moment after its turn
(2-2.7 s, after a pause on the bare skeleton: faster read as a flash); the earlier fade of
the window read as a transition, not as an app loading. A return gets the short boot (about
3 s with its loading at twice the speed): the BIOS line, one `[ OK ]` line per changelog
entry not seen yet, the login. It runs on a new release, once, and after 7 days without
one; otherwise nothing. Any key, click, touch or wheel skips it.
`src/scripts/boot-init.js`, inline before the first paint, decides and marks `<html>`; the
screen covers the window already drawn, so the headline stays the LCP (264 ms measured
under the screen). A release is detected by the set of changelog ids seen, not the latest
one: entries of the same day have no order. No storage, an automated browser or a tab
opened in the background: no boot. Rejected: the concept's shorter variants (A POST, B the
logo flying into the list, C two lines for the return), which read as a loading screen more
than as a system; E, an ssh session, close but less of a boot; a boot on every visit or on
a timer alone, which repeats itself or misses the releases. The cost is against #15 (the
page change stays instant): it holds only because the boot is rare and skippable.

## #38 - An empty agent page says what it does, not which tools it has

**Status:** active

Chosen with Simone on `docs/concepts/concept-p-agente-ingresso.html`, variant D. The page
keeps today's quiet: title, introduction, the four example questions; in place of the
tools listed by name, three lines on what the agent does (searches the site, reads the
code, starts sub-agents), each with the token it becomes in a conversation, and one
sentence on the triage and the daily credits. The visitor learns how to read the work before
asking. Rejected: a recorded conversation that replays itself (A, nine seconds before you
can type), a welcome message from the agent (B, the right content but too much space), a
turn drawn as a chain (C, explains the plumbing more than the use).

## #39 - The chat by turn: the question in a bubble, the work as tokens

**Status:** active

Chosen with Simone on `docs/concepts/concept-q-agente-chat.html`, variant D2. Before, the
question and the answer differed only by font, every tool call was the same row of name and
raw JSON on the same veil, and tokens and credits came after every step, three times an
answer. Now the visitor's message is a lilac bubble on the right, the same as the home's
card; the agent's messages between two questions are one turn, its work under one header
(state, steps, tokens and credits once) as tokens with an icon per family, a readable
sentence and what came back (3 results, 212 lines), each opening its call and result; a
sub-agent is a token that opens its sheet; the reasoning opens from the header. A
sub-agent's sheet shows its calls as the same tokens (`StepToken.svelte`,
`StepDetail.svelte`, shared so the two never drift). The field's panel and the sheet take a
light veil, `surface` at 40%: the `panel` at 60% they had dug a darker hole in the glass,
the full `surface` read as white. Rejected: a list with a row per step (A), a panel that
folds into one line (B, kept as the header), a hue per tool family (C, against the two
colors of #15), a thread of nodes, a log in mono and a time waterfall (D1, D3, D4).

## #40 - The projects page grouped by status

**Status:** active

Chosen with Simone on `docs/concepts/concept-r-progetti.html`, variant C. Before, the page
was 24 identical rows by creation date under a status filter; the showcase showed only in
the sidebar, covers and logos nowhere. Now the status is the structure: in progress as
wide rows with the cover, the showcase first in the order of `featured.json` with its
badge; maintained and completed, then ideas and archived, as compact rows with the logo
(`groupByStatus` in `src/lib/listing.ts`, `ProjectRow.svelte`). The groups replace the
status filter and its legend; search, tags and sort stay in the URL, and a sort other than
the default drops the showcase's precedence. Covers and logos are resolved at build with
`getImage` (`src/lib/project-pictures.ts`), so the island places the same optimized files.
Rejected: the showcase as cards above a compact registry (A, the split of archived #5 made
by choice instead of status) and its mosaic (A1), a dense index with the cover in a side
panel that follows the pointer (B).

## #41 - The method shown with its proofs, the home's note named in `featured.json`

**Status:** active

Chosen with Simone on `docs/concepts/concept-s-metodo.html`, variant A. The method index
repeated the sidebar and left half the pane empty. Now each note's `quote` stands in large
type next to at most three proofs, each a published project, a page of the site (`agent`,
`changelog`) or a public URL with its title, with a one-line note. The proofs live in each
language's frontmatter (`proofs`), and the build checks the same targets in every language
and that a project is published. Since every note now has a quote, the home's method card
(#30) no longer takes the first one that has it: the note is named in `featured.json`
(`method`), checked at build, with the old rule as fallback. Rejected: one essay to read
in three minutes (B, the detail pages would become duplicates) and one real case told end
to end, the site's agent (C, kept as a possible closing box).

## #42 - Now from the repos' activity, read at build

**Status:** active

Chosen with Simone on `docs/concepts/concept-t-adesso.html`, variant D. The Now page was a
list of hand-written entries, each tied to a project, the last one five weeks old under a
subtitle that said "updated from the projects". Now one dated note written by hand (the
latest `now` entry, `project` optional), then this site and every project in progress with
its `now` line (in every language or none, the excerpt otherwise), eight weeks of commits
and the last one; past 21 days without a commit a project moves to "Paused" on its own
(`src/lib/activity.ts`, `src/lib/now-board.ts`). GitHub is read at build, so the page stays
static and refreshes with every deploy. Dates and counts only, never messages: a private
repo is named in `activityRepo` (never shown as a link) and read with
`GITHUB_ACTIVITY_TOKEN`, a build variable separate from the agent's `GITHUB_TOKEN`, which
stays public-only and a Worker secret. A repo that cannot be read falls back to `updated`
in `meta.json` with a warning in the build log; the build does not fail. A stalled or
overloaded request is asked again twice, with a growing wait, four repos at a time: the
first deploy lost three rows to requests that hung for the whole timeout. Rejected: a
monthly snapshot by hand above the activity (A, the hand part still ages), the activity
with no hand line (B), everything automatic (C, no voice), and reading GitHub on the Worker
at each visit (one more dynamic page, GitHub on every cold visit). The cost: GitHub is a
build input, and a project with no readable repo shows a `meta.json` date that can be
wrong.

## #43 - About: the path as steps, an optional photo

**Status:** active

Chosen with Simone on `docs/concepts/concept-u-chi-sono.html`, variant A for the path. The
second paragraph told five steps in one sentence; now the frontmatter holds `lead`, `path`
(steps oldest first with `when`, title, note and an optional published project, the same
steps in every language, checked at build) and `certification`, shown as a badge. `when`
is a year or a word ("poi", "oggi") where the texts give no year: dates are not made up.
The agent reads lead, steps and certification as text from its index. The photo is
`photo: image()`, one file for every language, in its natural colors with the glass edge
of the covers; until there is one the page shows none, and for now it opens the "Scrivimi"
column (A1, position still open). Rejected: the photo beside the title (A, first round),
the lilac and monitor treatments, the photo as a business card with the prose untouched
(B), a large portrait with the path as a horizontal strip (C).

## #44 - Writing exists only while it has a published article

**Status:** active

The only article (January 2025) described a site that no longer exists, and the agent read
it as current. It went to `published: false`, and a section with nothing to read is not
shown: no list row, no listing page, no sitemap entry, no 404 suggestion, all keyed on the
published articles of the language. The RSS feed stays, empty, so subscribers keep it.
Publishing an article brings the section back with no other change. Rejected: keeping the
stale article (wrong facts in the agent's answers), an empty listing page with a "coming
soon" (a dead section in the list), removing the section and its routes (to rebuild later).

## #45 - Articles can be MDX, with charts and diagrams built from the site's components

**Status:** active

An article can explain with a chart or a diagram instead of an image: an image does not
follow the theme, cannot be read by the agent and is awkward to update. `@astrojs/mdx` is
Astro's standard for components in content, and only the articles' collection accepts it.
The page passes the components, so the text has no imports and the agent's index reads the
data as written; `View` reuses `RenderView` and the validation of `render.ts`, so a wrong
chart fails the build. Drafts show in `pnpm dev`, so an article is read in place without
touching `published`. Rejected: fenced blocks of JSON turned into HTML by a plugin (a second
renderer of the same views and a closed set of elements), images generated by a script (the
problems above), MDX in every collection (no use yet).

## #46 - The triage's decision model is chosen on our own messages, not on a leaderboard

**Status:** active

The triage moved from Jev 1.13 to `liquid/d1-ultra`, after `pnpm eval:decision` on seven models
and the 79 labeled messages (November 2026): 1 wrong decision against 4, 1 attack through out of
19 against 3, no decision changed by opaque option names, about 250 ms. The set is in this
public repo, so a model could have seen it and the result holds for these messages only;
held-out thresholds keep the comparison from flattering a model, and opaque names catch a score
that leans on an option's name or position. The off-topic and abuse
thresholds stayed: both sit inside d1-ultra's margin. Small talk went to 0.85, since a question
about the tools scored 0.80. The transports that served only Jev (TypeSafe direct, Workers AI)
are gone: on another model they would call a different one under the wrong thresholds. Rejected:
`baseten/mammoth-1` (0 mistakes, but 11 with opaque names), `nace-ai/drex-max` (first on the
Artificial Analysis index, 606 ms and a 429 here), staying on Jev (`typesafe/jev-1.14` makes the
same mistakes as 1.13), lowering the abuse threshold to 0.2 (0 mistakes, fitted on one message).

## #47 - The site installs as an app, with a hand-written service worker and pages network first

**Status:** active

A manifest per language (`src/pages/[lang]/manifest.webmanifest.ts`, one `id` so it is one app),
"any" and "maskable" icons, shortcuts and screenshots (`pnpm pwa-screenshots`). The service
worker (`src/scripts/sw.js`, served at `/sw.js` with the build's commit) keeps one cache per
build: pages network first, so a release shows at once and the boot sees it (#37), with the
copy of the last visit after 4 s or without a network; `/_astro/*` cache first; a page never
visited gets `/<lang>/offline`, which lists the kept pages. It never touches `/agents/*`.
Installed on iOS the viewport follows varco and flux: 100lvh, the body adds the status bar back,
the fixed layers reach the physical bottom (`global.css`, only where `-webkit-touch-callout`
exists). The window floats (concept V, B): it starts just under the status bar with its toolbar
below iOS 26's blur band, keeps one margin at the sides, and stands off the bottom by the home
indicator's zone plus 6px. Rejected: the whole window below the band (an empty strip of
wallpaper, the first version), the glass edge to edge (A, the phone loses the desk).
Rejected: `@vite-pwa/astro` (configuring it around the Worker's routes and the CSP costs more
than a small worker written once), precaching the whole site (every release would download
every page for a rare offline read), a custom install banner (Chrome has its own, iOS
installs from the Share menu).

## #48 - Project tags are filters from a closed vocabulary, technologies go in the stack

**Status:** active, implemented

Free tags had grown to 80, two thirds of them on a single project: clicking one narrowed the
list to that entry, and rows repeated the same three technologies. A tag is now a filter: it
comes from a closed vocabulary with a label per language, a project has 1-4 of them (the kind
of project first, the language last), and a tag shared by fewer than 2 published projects
fails the build. Technologies are a separate field, the stack, shown on the project page and
read by the agent and the workspace search, never offered as filters. Rejected: keeping free
tags and pruning them by hand (they grow back with every new entry, nothing checks them),
dropping tags altogether (the kind of project and the language are the filters visitors
use).

## #49 - The light theme turns periwinkle: cool greys, the accent's violet kept

**Status:** active, implemented

The lilac light theme of #27 read pink: its greys had more red than green (`#e9e5f1`,
`#bcb2dc`) and the glass's 140% saturation pushed them. The light theme is now periwinkle,
cool like the dark one: greys with green at least equal to red (glass `#e5e8f2`, desk
`#aeb6da`), ink almost black with a blue cast, the wallpaper's veil and point of light in a
bluer indigo (`--wall-tint` `#4f55e0`, the accent in the dark). The accent stays `#5f40d6`,
so the site's violet is the same mark in both themes; the minimum grey `#525870` holds 5.7:1
where the glass is lightest (measured). The browser bars, the light covers and logos (from
the render scripts) and the portrait's background follow. From concept I
(`docs/concepts/concept-i-chiaro.html`), round 2, variant D1. Rejected: D, the same surfaces
with an indigo accent (the mark would change between themes), slate greys with violet only
in the accent (E) and warm stone (F), both further from the dark theme's cool light.
