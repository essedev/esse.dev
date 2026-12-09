# Cycles 25-26 (archive)

Cycles archived from `docs/CYCLES.md`, numbering intact. The earlier ones in
`CYCLES-1-6.md`, `CYCLES-7-8.md`, `CYCLES-9-10.md`, `CYCLES-11-12.md`, `CYCLES-13-14.md`,
`CYCLES-15-16.md`, `CYCLES-17-18.md`, `CYCLES-19-20.md`, `CYCLES-21-22.md` and
`CYCLES-23-24.md`.

---

## Cycle 25 - Agent states and error pages from concept G (2026-10-06)

What the visitor sees while waiting and when something breaks (`3a9964a` .. `e39bf1c`),
from concept G (`docs/concepts/concept-g-stati.html`, #24).

- **Agent at work:** the only wait state was "thinking", gone at the first token, and errors
  arrived raw in English. A status line under the answer now follows the real phase (Jev,
  thinking, reasoning, the tool at work, writing, retry with countdown), read by
  `phaseOf` in `src/agent/phase.ts` from what the client already receives; the phase decodes
  from block glyphs into the word (`AgentStatus.svelte`). The streamed text is born in the
  accent and cools to the text color (`phosphor.ts`).
- **Recovery states:** a resumed conversation, a dropped and restored connection, and errors
  by kind (`errorKind`: provider, timeout, aborted, internal) in the visitor's language,
  with the raw text under "details". E2E in `tests/e2e/agent-states.spec.ts` against a fake
  socket (`routeWebSocket`), with no model calls.
- **Edge states:** a message sent during an answer waits under it, marked as queued
  (`view.queued`), with the status line above it; a socket that never opens says so after
  8 s; before hydration the field is already in place, disabled (`AgentFallback.astro`, the
  `client:only` fallback), with a `<noscript>` line; a conversation that expires with the
  page open comes back empty. Cloudflare's own error pages (a Worker that throws outside
  Astro) stay as they are: custom error rules need a paid plan.
- **Reduced motion:** the global `animation: none; transition: none` turned off everything,
  colors and phosphor included. Now only displacement stops and gets an equivalent that
  stays put (icons glow, the error number keeps a still fringe, the drawer fades), #25;
  `tests/e2e/motion.spec.ts` checks both sides.
- **Favicon:** the tilde of Departure Mono in place of the cursor, same style, from concept H
  (A), #26; `pnpm favicons` regenerated the set in `public/`.
- **404:** the number as a disturbed CRT signal; the catch-all computes on the Worker the
  pages closest to the wrong path (`src/lib/suggest.ts`, edit distance on routes and slugs)
  and offers the list search (`?q=` with the words of the path) and the agent (`?ask=`).
- **500:** it did not exist (Astro's default page). `src/pages/500.astro`, on the Worker,
  logs the error with the `cf-ray` id and shows only that id to quote, with the digits full
  of snow: same family as the 404, the noise says the fault is on the site's side.
- **Next step:** the Open items of the ROADMAP and the production secrets for
  `draft_message`.

## Cycle 26 - A light theme, and more light in the dark one (2026-10-08)

The site in two themes, then the project images and the dark theme to match (`90fc3bb` ..
`7615ce6`), from concepts I, J and K (`docs/concepts/`).

- **Light theme (#27):** the same lab by day, from concept I, variant C: muted violet
  wallpaper, lilac grey glass (the first version, white glass on lavender paper, read as too
  white), accent `#5f40d6`, minimum text grey `#57526a` at 4.7:1 where the glass is
  lightest. The CRT veil turns into print. The light values override the `@theme` ones under
  `:root[data-theme='light']`; the white and black written by hand go through variables
  (`--veil-rgb`, `--shade-rgb`, `--glass-edge`), so the dark theme does not move.
- **Choice of theme:** it follows the system until the visitor picks one with the toggle in
  the toolbar; a pick equal to the system's is not saved. `src/scripts/theme-init.js`, inline
  in the head, sets `data-theme` before the first paint, with its CSP hash computed in
  `astro.config.mjs` from the same file; `src/scripts/theme.ts` flips it and updates
  `theme-color`. The sun and moon are pixel icons (`ui/PixelIcon.astro`), 1 px cells on a 15
  grid from concept J, variant B (the 2 px cells were coarser than Departure Mono): the one
  exception to "icons only Lucide".
- **Project images in both themes (#28):** `render-logo.ts` and `render-cover.ts` write a
  `-light` variant next to every logo and designed cover, the accent darkened in OKLCH
  (`scripts/light-accent.ts`), declared as `logoLight` and `cover.srcLight`. The first light
  cover stood 1.01:1 against the pane and the tiles melted into the list: the ground goes to
  a mid lavender, the tiles take the bright accent's tint. App icons, screenshots and OG
  images stay single.
- **Dark theme (#27):** more light from concept K, variant A: the desk to `#0a0912`, the
  wallpaper's veil and point of light doubled, the surfaces unchanged.
- **Finishing touches:** the home's suggestions always below the intro (two columns ended
  halfway down a tall pane); the Turnstile widget drawn in the site's theme.
- **Tests:** `tests/e2e/theme.spec.ts`: system theme, toggle that survives a reload, back to
  the system, logo and cover of the theme.
- **CLAUDE.md:** the two themes in the design system; gotcha of an edited `meta.json`
  invisible in dev (`.astro/data-store.json`).
- **Next step:** unchanged, the Open items of the ROADMAP and the production secrets for
  `draft_message`.
