---
slug: "webshard"
title: "webshard"
excerpt: "Self-hosted artifacts for any HTML: I publish a page from the terminal, whoever has the link comments on the exact spot, and an agent reads the comments and publishes the next version."
now: "Since December it has proposals, boards and an MCP server: Claude works on it from claude.ai too, without a terminal."
---

With coding agents, a mock, a prototype or a document is more and more often an HTML file. Showing it to someone, though, meant a deploy per mock, a hosting project per client or an account for whoever opens it. webshard is a Cloudflare Worker with a small CLI: `shard push page.html` uploads the page and copies the link, and the same command on the same file updates that link while the others are looking at it.

## How it works

- Every page lives at `/<id>/`, with a random 128-bit id: the link is the only secret. There is no index, search engines stay out, and a wrong id, a removed page and an expired one all answer with the same 404.
- An HTML file brings along what it uses (images, CSS, fonts) from its repo, so relative links work untouched. Every push is a new version, and the earlier ones stay reachable.
- Comments go on the exact spot of the page, Figma style, with no account: whoever opens the link types a name, and a personal link makes that name verified. Every thread has its replies, gets resolved and reopened, and keeps its history.
- Every page runs in an iframe on a host of its own, so its JavaScript cannot reach the comment keys or the other pages.
- An agent can run the loop: `shard comments` gives the open threads as Markdown, the agent applies them, answers the ones it leaves out and publishes the new version closing the threads it resolved. It is written as a skill, read by Claude Code, Codex and the other agents.
- A team member can propose a version instead of publishing it: the proposal sits on the same link but only the team sees it, it can be compared with the current one, and once someone accepts it, it becomes the new version and closes the comments it answered. If another version came out meanwhile, the server merges the two changes by itself and asks for help only when they touch the same lines.
- A board puts several pages side by side on a plane you can move around and zoom: the screens of a flow, the variants of a proposal, the same page on a phone and on a desktop. An agent composes it with one command, and every frame can be commented on like the page on its own.
- An MCP server gives Claude the same tools as the CLI, from claude.ai too, without a terminal: it reads the comments, proposes, composes boards. It connects through my browser, with no extra login.

It started in early November as mockbox, a place to put my mocks behind a link; the review loop with colleagues and clients came later, and the name with it. Similar projects exist: this one keeps for itself a verified name without an account, a version that says which comments it resolves, and a size you can read in an hour.

It all lives in one Cloudflare account: the Worker, R2 for the files, D1 for the comments, a Durable Object per page, which tells whoever is looking at it when a new version arrives, and KV for Claude's connections. It is open source under the MIT license.
