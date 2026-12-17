---
slug: "darwin-chess"
title: "darwin-chess"
excerpt: "A cheap LLM agent writes a chess engine in Rust from an empty project and keeps evolving it on its own: a change stays only if it beats the previous version in real games."
why: "The agent controls the whole engine and has no access to the environment that verifies it: it can neither see it nor touch it. Even the legal-move check uses random positions, because the counts for the standard ones are known and could be written in by hand."
now: "Paused since 17 December, after 42 generations: with the compute I have at home the engine no longer improves, and its last champion keeps playing on Lichess."
---

I wanted to see how far a cheap agent gets when left alone, as long as it cannot cheat on the measurement. Chess is the ideal environment: the verdict is a game, it costs little and nobody can argue with it. So I gave Claude Haiku an empty Rust project and a single rule: a change survives if it beats the previous version.

## How it works

- The engine belongs to the agent: it writes it, changes it and submits its changes. Every accepted submission is a generation, and every generation is a commit.
- The verification environment is out of its reach. A submission has to compile, generate the right moves on random positions, hold up in a few test games and then win a match against the reigning champion, settled by a statistical test and not by eye. Every engine plays in its own container, with no network.
- Every new champion faces Stockfish at limited strength over a ladder of levels. What comes out is an Elo with its margin of error.
- Every session starts from a fresh context: what the agent knows lives in the history of the code, in the ledger of experiments and in its own notes. Every so often it rereads everything and rewrites its own strategy.
- On Lichess a bot plays with the reigning champion, when Lichess lets it. Nothing is judged there: the losses go back to the agent as lessons, analysed by Stockfish.

## How it went

In 22 days, from 25 November to 17 December, the agent took the engine from an empty project to generation 42. The whole history stays on [darwin.esse.dev](https://darwin.esse.dev), with the games, the agent's reasoning and the spend.

- The Elo against strength-limited Stockfish rose from about 1,100, at the first measured generation, to 2,756 ± 53. On Lichess, against other bots, the last champion plays at around 2,200: the two scales do not compare, because strength-limited Stockfish blunders on purpose.
- The referee judged 93 changes and promoted 43. Many other sessions ended without submitting anything: since 3 December the agent works across days, on a workbench that stays from one session to the next.
- The 500 sessions cost $5.47 in all, about a cent each. What queued up was the CPU that plays the games, not the model.
- In the first days the agent applied the textbook techniques more or less in the order it knows them: seven generations in one night, from 1,488 to 2,112 Elo. Before that, for four generations, it had only tweaked the evaluation: it was supposed to reread its own history every ten attempts and had never done it, because of a bug of mine.
- The biggest steps of the second half came from an evaluation the agent trained instead of writing it: a small network on top of its hand-written evaluation (+63 Elo), then the same network on labels from a deeper search (+82). That was the plan from the start: the chess knowledge was to come from a network trained on the engine's games, not from the model's memory.

One limit is worth saying: much of the climb is the agent applying known techniques under a verification it cannot bend, not a discovery.

## Why it is paused

After 13 December no change beat the champion again. The ideas left were worth 2 to 5 points, and with the games the server plays in a day the referee can only tell gains of 10 or more apart with confidence. The agent got there on its own: in its notes it had written that the bottleneck was the measurement. Going further would take much more compute, and I did not want to give it more: on 17 December I paused it. Its last engine, gen-42, keeps playing on Lichess, and every game still gets its analysis and commentary.

It is the way I work with agents every day, taken to the extreme: I let them go fast and put the verification where they cannot bend it. Here the verification is a game. In real work it is tests, checks and measurements, and they have to be built first: it is [measure instead of trusting](/en/method/measure).

It runs on a fanless MacBook Air M4, at home. The code is open source under the MIT license.
