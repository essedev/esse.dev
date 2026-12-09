# Projects

How the site's projects are chosen and told (M16 in `docs/ROADMAP.md`). The entries are in
`src/content/projects/`, the showcase in `src/config/featured.json`. The repo is public
and the agent reads its docs: only what can be published goes here. Reserved items
(clients, other people's work, projects not to be named) are not written in any file of
the repo.

## Principles

1. **Ideas have a history.** A project is told with the iterations that preceded it, even
   the abandoned ones, for transparency: the same the site declares about working with AI.
   The iterations are data, not only prose (see the `previously` field below).
2. **Families, not isolated entries.** A recurring theme becomes a single item that tells
   the attempts in order, instead of many entries of a few commits.
3. **The real need is stated.** The personal context a project comes from ("since I moved
   to Milan") is worth more than a list of features.
4. **The status is honest.** An idea is an idea, a client site is a site; what has aged is
   updated before showing it, or stays hidden.
5. **Discretion where needed.** A skill can be told without naming the products: the
   crypto chapter talks about SolPlace and describes the rest without names.
6. **Ambitious ideas and measurement first.** Agent systems, harnesses that do not fool
   themselves, research with numbers: that is the profile. Client sites go at the bottom.

## Voice

Applies to the whole site: entries, pages, articles.

- First person, clean but young, direct sentences linked to each other: a short one is an
  effect, not the default. Technical terms where needed ("review", "prod"), without overdoing
  the jargon.
- AI-first and enthusiastic, never defensive: the human is not the brake that validates
  the AI, they design the system (architecture, context, checks) and that is why they can
  go fast. Engineering solidity is what allows delegating more, not what limits it.
- Light and a bit self-ironic, with substance: plain sentences, no manifesto register
  ("a simple principle", "AI-native", three beats in a row).
- The work at Yellow Tech is told in the plural, with the team: the technical role shows
  through what I do, without claiming that decisions go through me. The home's headline is
  the exception: it is about me, in the singular, and the About page tells the team.
- Banned: maxims of a seasoned craftsman ("the craft", "the value is not X, it is Y"),
  philosophical tone, LLM buzzwords (actionable, leverage), inflated metrics.
- Register by status: a real project is a technical story; an idea or a spike is a short
  entry (what, what I learned, why it stopped).

## The `previously` field

The earlier iterations of an idea, oldest first: `previously: [{ name, year, note }]` in
the frontmatter of each `<lang>.md`, with the same name and year in every language (the
build checks it) and the translated note. The entry shows them as "Before this", the
agent finds them in the index. Optional; the family's entry uses it for the attempts
that do not have an entry of their own. Why in the text and not in `meta.json`:
DECISIONS #20.

## Sorting

Decided with Simone on 2026-10-04 and applied in Cycle 21: every item has its entry, the
new ones in first draft.

**Showcase** (6): Relay, darwin-chess, Nexus, Motio, Varco, Floppy. On 2026-11-26 darwin-chess
and Motio took the places of pgbee and Zeno, the two entries that had been still the longest;
both moved to the registry, and Zeno comes back when work on it resumes. On 2026-10-27 Varco took
Portsage's place and Floppy mcpbelt's; both moved to the registry. Floppy comes from what a small
team needed: the entry says "a small team" and never who they are. Zeno and Varco are private: entries without a
link to the repo (Varco links its site). The iterations of Nexus (`previously`) are Plannerinator, then
the personal assistants: Verbosa, NanoClaw, Life Terminal, Almanac, Nexus in Elixir, Bob,
which stopped the day Nexus restarted.

**Registry**:

- Portsage, mcpbelt, pgbee, Zeno.
- Copilota: a copilot for sales calls, macOS app in Swift with the backend inside the app,
  transcription of both channels, cards from the knowledge base, Nemotron locally. Private
  repo.
- Edge Lab (repo `printor`): where an LLM gives a real edge in trading, a harness built to
  resist self-deception.
- Media Hub (repo `home-media`): the home server and the TV app (see below).
- Watch OS: firmware for a smartwatch that is a voice client of an agent. Archived on
  2026-12-09: pendant is its successor, and the entry says so.
- pendant (2026-12-09): the iOS app that streams the Omi pendant's audio to Nexus instead of
  Omi's cloud; the DIY ESP32-S3 pendant, designed and never built, is in `previously`. Public
  repo; the cover is a padded panel of the simulator's demo screens, dark and light.
- webshard (2026-12-09): self-hosted artifacts for any HTML, with comments on the spot and an
  agent closing the review loop. Public repo; the cover is its README screenshot, a fictional
  page. A showcase candidate once it has been used with a client.
- IDKCraft: a voxel game in Kotlin, with IDKCraft Studio generating pixel-art textures
  via image models, with reference images to keep the style.
- Local LLM Experiments, a single item on local LLMs: Local LLM Eval, LLM Dash and, since
  2026-11-26, moe-stream (a RAM cap for MoE models in llama.cpp), told as a chapter while its
  repo is private.
- piezo: a modular synth in the browser that an agent builds with you. Private repo, sign-up
  closed: an entry with no repo or site link until it opens.
- Milan: Varco carries based-routing (multi-origin trip planner on the Lombardy network) and
  Milanoz in `previously`, with the move to Milan in 2026 as its opening; the Milan entry is
  hidden (2026-10-27).
- Personal servers, a single item: monitor (`status.esse.dev`) and server-ops. Both repos are
  private, so the entry has no repo link.
- Experiments on Solana, a single item (folder `solplace`): SolPlace by name, the rest
  without.
- doppia.os: one of the first projects with AI, while the coding agents were arriving. The
  spring effect on window dragging, first written by hand in Svelte and then with AI;
  today something like this is a benchmark for local models. The story is the entry.
- Ethicode.
- Pigeon, Flux (leaves the showcase), Bu Do Kan (site on `budokan-v2`), L.R.L. Elettrica.

**Ideas**: Maia, with Cosmoscope and Upstream as earlier iterations; Minerd, the idle game
as the base of a game that updates itself with AI.

**Out**: Horizon and Casussy (almost no work), Templator (hidden until updated), Wavelength
(AI radio with a multi-agent newsroom, hidden while it is rebuilt for a hackathon), Haystack,
CORE, Didattica Integrata, Kebabbivori, CamperPlan.

## Media Hub

It is told as the home server and the apps that use it, not as a torrent client: a
multi-app launcher on a single backend, a media server that starts the video while it
downloads (remux to fMP4 for the browser), an app for the Samsung TV (Tizen, sideloaded)
that replaces the CasaOS + Jellyfin stack. The protocol is named once, with no indexers or
sources.

Screenshots only from a demo instance with freely licensed films, loaded as files already
on disk (the library accepts them without going through search): the open films of the
Blender Foundation (Big Buck Bunny, Sintel, Tears of Steel, Spring) and the public-domain
ones from the Internet Archive. No poster of commercial films in frame, not even from the
metadata.

## Images

Every project page opens with a cover and has a logo beside the title and in the list row.
Both are files in the project's folder, declared in `meta.json` (`logo`, `cover` with its
`focus`) and validated by `image()`: a wrong path fails the build.

- **Cover, three sources, in this order.** A real screenshot of the interface, full bleed; a
  designed panel for projects with nothing to show (CLI, backend, firmware, idea) or with
  only a small screenshot, rendered with `scripts/render-cover.ts` from a `cover.json` kept
  next to it; the generated cover (accent veil and the Lucide `icon` from `meta.json`) when
  there is neither.
- **No text in a cover.** No title, tagline or command drawn into the image: the logo, the
  heading and the excerpt say them right below, translated, while text in an image stays in
  one language. A designed cover is one panel (code, a list or a screenshot) centered on the
  accent's glow, inside the 16:9 crop of mobile. A small screenshot goes in a panel rather
  than full bleed, which would blow it up. Several phone screenshots go side by side in one padded panel
  (`padding`), with the light theme's screens in the light cover (`imageLight`) when the app has
  them, as pendant does. A code or list panel has one width for every
  cover (`TEXT_WIDTH` in the script, about 42 characters a line), so they read as one family in
  the list; a longer line stops the render.
- **Screenshots only from demo data.** No real personal data, no client or company names,
  no copyrighted posters or third-party content, no paths of private repos. A screenshot is
  looked at before it is saved. Dark interfaces where the project has a dark mode.
- **Cover file**: WebP, at least 1600 px wide, at most 300 KB; it is cropped to 21:9 on
  desktop and 16:9 on mobile around `focus` (`top`, `center`, `bottom`).
- **Logo file**: always the same tile, a 128 square with the corner of `scripts/render-logo.ts`
  (28) and no margin, so the list reads as one row of icons and the logo stands out over a
  bright cover; `tests/unit/logos.test.ts` compares every logo's silhouette with it. A free mark
  (pgbee, Zeno, Nexus, Budokan, Motio, darwin-chess, piezo, webshard) goes on the shared tile
  with `scripts/render-logo.ts <mark-file> <accent>`; a project without a mark gets a Lucide
  glyph on the same tile (`render-logo.ts <lucide-name> <accent>`). An app's own icon (Relay,
  Copilota, Portsage, Floppy, Varco, pendant) is never used as it comes, since iOS draws it full
  bleed and macOS with its own corner, margin and shadow: `render-logo.ts --icon <icon-file>`
  cuts it to its opaque body and clips it to the tile, `--overscan` enlarging it when its corner
  is rounder (0.02 for the macOS ones). Never a template favicon (Vite, Astro) and never the logo
  of a third party.
- **Two themes** (DECISIONS #28): a logo from `render-logo.ts` and a designed cover from
  `render-cover.ts` have a light variant next to them (`logo-light.svg`, `cover-light.webp`),
  written by the same script and declared as `logoLight` and `cover.srcLight`. An app
  icon has one only unless the app has a light one too (`--icon-light`, as pendant); a screenshot
  and the generated cover have one only, unless the project renders the same view in both themes (Varco's map from its `design/og.html`, Floppy's landing,
  darwin-chess's Live page, Motio's site).
- **Text in a cover**: Varco's cover is its share image, title in Italian included, by
  Simone's choice (2026-10-27); pgbee's is a frame of its video, with the English caption;
  Floppy's is the hero of its own landing page (`floppy/site/`), in both themes; Motio's is the
  hero of its site, with the English headline.
- **Weight**: no source file over 300 KB. The pixel-art archive cost 80 MB of history.
