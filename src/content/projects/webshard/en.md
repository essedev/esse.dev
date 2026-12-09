---
slug: "webshard"
title: "webshard"
excerpt: "Self-hosted artifacts for any HTML: I publish a page from the terminal, whoever has the link comments on the exact spot, and an agent reads the comments and publishes the next version."
now: "The review loop is live; what comes next is decided by the first real round with a client."
---

With coding agents, a mock, a prototype or a document is more and more often an HTML file. Showing it to someone, though, meant a deploy per mock, a hosting project per client or an account for whoever opens it. webshard is a Cloudflare Worker with a small CLI: `shard push page.html` uploads the page and copies the link, and the same command on the same file updates that link while the others are looking at it.

## How it works

- Every page lives at `/<id>/`, with a random 128-bit id: the link is the only secret. There is no index, search engines stay out, and a wrong id, a removed page and an expired one all answer with the same 404.
- An HTML file brings along what it uses (images, CSS, fonts) from its repo, so relative links work untouched. Every push is a new version, and the earlier ones stay reachable.
- Comments go on the exact spot of the page, Figma style, with no account: whoever opens the link types a name, and a personal link makes that name verified. Every thread has its replies, gets resolved and reopened, and keeps its history.
- Every page runs in an iframe on a host of its own, so its JavaScript cannot reach the comment keys or the other pages.
- An agent can run the loop: `shard comments` gives the open threads as Markdown, the agent applies them, answers the ones it leaves out and publishes the new version closing the threads it resolved. It is written as a skill, read by Claude Code, Codex and the other agents.

It started in early November as mockbox, a place to put my mocks behind a link; the review loop with colleagues and clients came later, and the name with it. Similar projects exist: this one keeps for itself a verified name without an account, a version that says which comments it resolves, and a size you can read in an hour.

It all lives in one Cloudflare account: the Worker, R2 for the files, D1 for the comments and a Durable Object per page, which tells whoever is looking at it when a new version arrives. It is open source under the MIT license.
