# AGENTS.md

Standing instructions for any coding agent working in this repository. `CLAUDE.md` imports this file, so every tool gets the same text. Update it when a convention changes.

## What this project is

Commander Arena is an unofficial, free, browser-based Magic: The Gathering Commander game: one human against an AI in v1, driven by a pure TypeScript rules engine that follows the Comprehensive Rules (CR). It runs in the browser and deploys as a static site on Cloudflare, plus one small Worker route that reads public Archidekt decks for import (`apps/web/worker/`).

The long-term goal is that the engine supports 100% of the existing cards; a card that costs a lot is built later, not left out (D-317).

Priorities, in order: rules correctness for every card marked supported; honesty (a card the engine does not fully understand is flagged, never guessed); determinism and testability; a legal and competent AI; polish.

Authoritative documents: `docs/SPEC.md` (the short current specification; section 17 is the index of amendments A1 to A31, whose results are in sections 1 to 16). When the SPEC and the CR disagree, the CR wins; record the discrepancy in `docs/ROADMAP.md` or `docs/RULES_COVERAGE.md`.

## Session start checklist

1. Read this file.
2. Read the SPEC sections your task touches: engine 4 and 5, cards 6 to 8, AI 9, UI 10, tests 12, milestones 15; section 17 only to resolve an amendment number cited in the code.
3. Check `docs/ARCHITECTURE.md` to see what exists and what is only planned.
4. Run `git status` and `git branch --show-current`. Work on a branch of its own for the task (`support-<deck>`, `fix-<topic>`, `feat-<topic>`), never on `main`.
5. Run the checks once to learn the baseline (commands below).

## Setup and commands

Needs Node 22 (`.nvmrc`) and the pnpm version pinned in `packageManager` in `package.json`. Dependencies are pinned exactly (`.npmrc` sets `save-exact`).

| Command | What it does |
| --- | --- |
| `pnpm install` | Install dependencies. |
| `pnpm dev` | Start the Vite dev server for `apps/web`. |
| `pnpm typecheck` | Run `tsc` in every package, in `apps/web` and in `tools`. |
| `pnpm lint` | Biome check, then the dependency-cruiser boundary rules (`pnpm lint:boundaries` runs only the latter). |
| `pnpm test` / `pnpm test:exhaustive` | Vitest across all projects with every test enabled, including the 200-game combat regression, AI game suites and precon soak. This is the exhaustive tier; nightly `Full` also runs it in four shards (D-250). |
| `pnpm test:pr` | The required-PR unit tier across all projects, including all fast AI tests. It keeps parser/golden correctness and precon deck-loading checks and uses the fixed-seed combat smoke. Exact AI game suites deferred to nightly are listed in `tools/test/pr-excluded.json`; the 200-game combat run, fixed 100-game AI check, 60-game combat group, precon full-game soak and repeated golden timing loop are explicitly tiered. CI uploads Vitest's test/import timing log and JSON results, and splits the tier into six shards by recorded time (`tools/test/shard-weights.json`; `node tools/test/shard-weights.ts --help` regenerates it from those logs). |
| `pnpm test:focus -- <test-path> [<test-path> ...]` | Run exactly the supplied test paths without PR exclusions, so focused tests retain their full behavior. Focused selection is assistance, not proof: follow with affected integration checks and use the broader PR tier for unknown/shared changes. |
| `pnpm test:soak` | The AI soak tests with 100 games each. The manual `Soak` workflow plays 500 on demand (D-132). |
| `pnpm e2e` | The Playwright browser tests of `apps/web` (needs Chromium: `pnpm --filter @commander-arena/web exec playwright install chromium`; a cloud session uses its preinstalled browser by itself). The nightly `Full` workflow runs them (D-250). |
| `pnpm e2e:multiplayer`, `pnpm e2e:campaign` | Browser tests on the real Worker (`wrangler dev`), nightly in `Full`: two players, an AI and a dropped connection at one table (`e2e/multiplayer/`); the story campaign: local D1, scripted Claude, real Scryfall (`e2e/campaign/`; `pnpm campaign:local` to play by hand). |
| `pnpm build` | Build packages and apps. Packages are consumed from source, so today only `apps/web` really builds. |
| `pnpm format` | `biome check --write .`: format and apply safe fixes. |
| `pnpm rule <number>` | Print a CR rule and its subrules from `docs/rules/comprehensive-rules.txt`. The file is Wizards' text and is not committed (D-246): fetch it with `pnpm rules:fetch`, or use a copy elsewhere with `pnpm rule --file <path>` or `COMMANDER_ARENA_CR_FILE`. |
| `pnpm rule --search <text>` | Find CR rules by title or text. |
| `pnpm rules:fetch` | Download the CR text into `docs/rules/` (git ignores it). Needs network access to Wizards of the Coast, so the owner runs it. |
| `pnpm coverage:cards --file <oracle_cards file>` | Run the card pipeline over Scryfall's bulk file; write `reports/coverage.md`, `reports/backlog.md` and `reports/templates.json` (only `templates.json` and `coverage-baseline.json` are committed: the other reports are regenerated, and the weekly `Coverage report` workflow publishes the numbers). `--download` fetches the file (network, owner only); `--check` compares with `reports/coverage-baseline.json`; `--update-baseline` rewrites it. See `docs/CORPUS.md`. |
| `pnpm corpus:templates --file <oracle_cards file>` | The same run, writing only `reports/backlog.md` and `reports/templates.json`. |
| `pnpm corpus:families (--file <oracle_cards file> \| --download)` | Group the unsupported cards' unparsed abilities into families (one grammar gap or one missing engine feature each; colours, basic land types, numbers and players normalised) and write `reports/families.md` and `reports/families.json`: the unlock order (greedy, by popularity weight of cards that become fully supported), each family's real lines, cards and a first-guess class. The batch list of the card support routines. Needs the bulk file, so the owner or a runner runs it; offline tests use SYNTHETIC cards. |
| `pnpm corpus:replay` | Replay the real example line of each template in `reports/templates.json` through today's parser; write `reports/template-replay.md` (not committed). Offline; an ability-level estimate, never a coverage number. |
| `pnpm corpus:decks --file <oracle_cards file> --deck <decklist> [--deck ...]` | Per-deck coverage: how much of each decklist (a file, or a folder of `.txt` files such as `decks/`) the engine fully supports, which cards block it and which shared blockers to fix first; writes `reports/decks.md` (not committed). Offline; owner supplies the real lists (`docs/CORPUS.md`). |
| `pnpm corpus:check-issue --body <file> [--card-data <file>]` | Is a "deck support" issue complete? It needs the names of the unsupported cards and their card data (the description's block, or the comment the workflow fetched, `--card-data`); a missing decklist, template report or build line is a note. One JSON line `{ complete, problems, notes, needsCardData, ... }`; exit 0 complete, 1 not. Offline. |
| `pnpm corpus:fetch-card-data --body <file> --out <file> [--digest <sha256>]` | The card data of an issue that has none of its own, looked up on Scryfall and written as the comment the triage workflow posts. Runs on a GitHub runner; a cloud session cannot reach Scryfall. |
| `pnpm corpus:fetch-rulings --body <file> --out <file> [--digest <sha256>]` | The Scryfall rulings of an issue's unsupported cards, as the comment the triage workflow posts (on a runner). `pnpm corpus:rulings-from-comment --comment <file> --body <file>` checks it against the description and writes the rulings outside the repository: research, never committed. |
| `pnpm corpus:from-issue --body <file> --issue <number>` | Add the unsupported cards a support issue carries (the import screen's "Ask for support on GitHub" button writes them, compressed, into the description) to the golden corpus as acceptance cards. Offline: save the issue's description to a file first. The way to get real card text in a cloud session, which cannot reach Scryfall (D-245, `docs/CORPUS.md`). `--fetched`: the file is the workflow's card data comment, not a description (D-290). |
| `node tools/public/preflight.ts [--root <dir>]` | Scan the tracked files for what must not be in a public repository: Wizards' text (D-246), secret-looking strings, e-mail addresses, links to private Claude sessions, and an employer's name when `PREFLIGHT_EMPLOYER` gives one. Tree only, not the history. Exit 1 on a finding. |
| `pnpm ai:arena --a <random\|casual\|greedy\|heuristic> --b <...> --games <even number> --seed <n> [--real-clock] [--precons [--pairing mirror\|cross]] [--log-slow <ms>]` | Plays two agents against each other on paired seeds with the seats swapped, on mirrored arena decks (or, with `--precons`, on the real precons of `apps/web/src/precons/snapshots/`, mirrored or precon against precon), and prints wins per agent and seat, draws, average turns, fallbacks, the reason histogram and the mean and slowest decision time of each agent (D-162, D-163, D-164). `--seats <3 to 6> --agents casual,greedy,heuristic` plays a table: each seed once per rotation of the agents (arena decks only); `--report` adds the measuring report (place, all-in attacks, avoidable block damage, removal targets) and `--events <file>` writes the events of each game. 200 games take several minutes (about 10 minutes on the precons); it is not part of any test run. |
| `node tools/ai/baseline.ts --ref main`, then `node tools/ai/benchmark.ts --games <n> [--seats <n>] [--shard i/n --out <file>] [--candidate-weights <json>] [--opponent greedy]` | The AI benchmark: this tree's HeuristicAgent (or another commit's, `--candidate`), with partial `AgentWeights` (`packages/ai/src/weights.ts`), against another commit's, or against the fixed GreedyAgent, on the precons, with a 95% interval and a verdict; `tools/ai/benchmark-report.ts` merges shards. The manual `AI benchmark` workflow runs it in 8 shards. |
| `node tools/ai/tune.ts --iterations <n> --pairs <n> --seed <n> --out <json> [--fields <paths>] [--seats <n>] [--resume <json>]` | Self-play SPSA tuning of chosen `AgentWeights` (issue 624); its header says how a tuned file is validated. The manual `AI tune` workflow runs it. |
| `node tools/ai/report.ts --body <issue description file> [--json]` | Replay a "That was a dumb move" issue (issue 627): decode its replay block, rebuild the decks, replay the actions to the reported AI decision and print the position from the AI seat; exit 0 replays, 1 not. The `AI report triage` workflow posts it on the issue. Offline. |
| `node tools/ai/human-compare.ts --file <games.json.gz> [--playout <samples>] [--horizon <turns>]` | Replay the games of a `game-history` issue's attached file (the menu's "Help us improve the AI") and, at each human decision, ask the HeuristicAgent from the human's view; print the disagreement rate by decision kind and the disagreements, judged by paired play-outs with `--playout`. A game of another engine or parser is skipped with its commit. Offline. |
| `node tools/ai/plan-compare.ts (--selfplay <games> \| --file <games.json.gz>) --positions <n> --arms sonnet,haiku,offline [--dry-run] [--out <json>]` | Compare planner setups of the Claude opponent on the same positions (the moments it asks for its turn plan, from HeuristicAgent self-play on the precons or from a `game-history` file): each arm's plan is played out on paired copies and set against the first arm, with each arm's cost. `offline` is the HeuristicAgent's own turn. The Claude arms call the API with the key in `ANTHROPIC_API_KEY`, so the owner runs them; `--dry-run` lists the positions and a rough cost without a call. |
| `node tools/ai/claude-games.ts --pairs <n> --setups tiers,haiku,offline [--max-cost <usd>] [--parallel <n>] [--dry-run] [--out <json>]` | Whole games of a setup of the Claude opponent (`tiers`: the app's default; `haiku`, `sonnet`, `opus`: that model in every role) against the offline AI on the precons, in pairs of one seed with the seats swapped: each setup's score with a 95% interval, the cost and the calls of a game, and the setups against the first. `offline` scores exactly 50% and makes no call. The Claude setups call the API with the key in `ANTHROPIC_API_KEY`, so the owner runs them, under the spending cap `--max-cost` (default 5 dollars); `--dry-run` lists the matchups and a guess of the cost without a call. |
| `node tools/ai/try-move.ts --body <issue description file> (--options \| --try '<action json>' ...)` | The engine check of the AI coach: list the legal actions of a reported decision, or play the reported action and alternatives out on redrawn copies and compare wins and scores for the AI seat. |
| `pnpm corpus:extract --file <oracle_cards file> --names <names file>` | Extract the named real cards into the golden corpus fixtures (`docs/CORPUS.md`; owner runs it). |
| `pnpm precon:snapshot --file <oracle_cards file> --deck <decklist> --id <id> --name "<name>" --blurb "<sentence>"` | Write the card-data snapshot of one precon, `apps/web/src/precons/snapshots/<id>.json`: the decklist as given plus the stored cards it names, read from the bulk file (no network; the owner runs it and commits the file). The web app lists only the precons that have a snapshot (D-137). See `docs/CORPUS.md`. |
| `pnpm precon:from-issue --body <issue file> (--file <oracle_cards file> \| --download)` | The snapshot and the decklist of the precon a "Precon issues" issue asks for. The triage workflow runs it on a runner and posts the snapshot, compressed, in a comment; `pnpm precon:from-comment --comment <file> --body <issue file>` decodes and checks it for the deck-support routine. |
| `pnpm creature-types:generate` | Regenerate `packages/engine/src/data/creature-types.ts` from CR 205.3m in `docs/rules/` (D-106). Never edit that file by hand; `tools/creature-types/creature-types.test.ts` fails when it differs from the rules text. |
| `pnpm planeswalker-types:generate` | Regenerate `packages/engine/src/data/planeswalker-types.ts` from CR 205.3j in `docs/rules/` and the planeswalker types an applied bulletin adds to it (D-200). Never edit that file by hand; `tools/creature-types/planeswalker-types.test.ts` fails when it differs from the sources. |

`pnpm coverage:cards` and `pnpm corpus:templates` need the Scryfall hosts that the cloud sandbox blocks, so the owner runs them locally and commits or pastes the results (`docs/CORPUS.md`); never invent report numbers. `pnpm corpus:replay` runs offline and is the work order between two owner runs. `pnpm corpus:decks` needs the bulk file the owner already has, plus decklists the owner supplies; it never invents a deck.

While you work, run what your change touches (D-126): `pnpm typecheck`, `pnpm lint`, the focused test paths (`pnpm test:focus -- <paths>`), then the affected packages and integration checks. `vitest related` is assistance, not proof: public barrels can over-select and runtime fixture dependencies can under-select. Run only the browser tests you added or changed. Mutation checks are for engine rules only: a handful of targeted ones per mechanic, on a scratch copy.

Before a pull request: `pnpm format`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, and `pnpm test:pr`. The PR tier runs deterministic rules/parser checks, all golden support/AST/diagnostic assertions, fast AI tests, the fixed combat smoke and precon loading; full game soaks and the repeated golden timing loop remain exhaustive/nightly. `pnpm test` and `pnpm test:exhaustive` still run every unit test. The complete suite and browser tests run nightly on `main` in the scheduled `Full` workflow (D-250), skipped when no commit entered `main` since its last scheduled run; a failure opens an issue. `pnpm test:soak` (100 games) and the manual `Soak` workflow (500 games) stay on demand. No tool formats Markdown, so keep `.md` files clean by hand.

Scripts under `tools/` are TypeScript run with `node file.ts` (Node type stripping). Use erasable syntax only, explicit `.ts` extensions on relative imports and Node built-ins only; do not add an npm dependency for tooling without the owner's approval.

## Repository map

| Path | Contents |
| --- | --- |
| `packages/engine` | Pure rules engine. Public API is `src/index.ts`. Rules in `src/rules/`, mana in `src/mana/`, the AST in `src/ast/`, fixtures in `src/cards/fixtures/`, the scenario DSL in `src/testing/` (the test-only entry `@commander-arena/engine/testing`, not part of `src/index.ts`). |
| `packages/cards` | Decklist parsing, Scryfall client and cache, the two-stage Oracle text parser (`src/convert/parser/`), the engine's real-card fixtures as the hand-written route (`src/convert/override.ts`), deck validation, coverage tooling. |
| `packages/ai` | `Agent` interface, `RandomLegalAgent`, `CasualAgent` (the web opponent, `src/casual-*.ts`), `GreedyAgent`, `HeuristicAgent` (`src/heuristic-*.ts`, D-163), the board evaluator, `playMatch` (D-162), `runGame`/`replayGame`. Depends on the engine public API only. |
| `apps/web` | React + Vite UI. The engine and AI run in a Web Worker (D-044). |
| `tools/boundaries` | dependency-cruiser rules (`rules.cjs`) and the test that proves they reject forbidden imports. |
| `tools/lint` | Biome GritQL plugin that bans nondeterministic APIs, and its test. |
| `tools/rules` | `pnpm rule` lookup and the CR downloader. |
| `tools/corpus` | `pnpm coverage:cards`, `pnpm corpus:templates`, `pnpm corpus:extract` over Scryfall's bulk file (owner runs them locally), `pnpm corpus:replay` (offline) and `pnpm corpus:decks` (per-deck coverage). |
| `tools/ai` | `pnpm ai:arena`: the match harness of `packages/ai` on the command line, with a decision-time report (D-162, D-163), the real precon decks for it and the precon soak test (`precons.ts`, `precons.test.ts`, D-164). |
| `tools/creature-types` | `pnpm creature-types:generate` and `pnpm planeswalker-types:generate`: the creature type table and the planeswalker type table of the engine, read from the CR text, and their tests. |
| `tools/perf` | The derive benchmark and the precon fingerprint (D-173): `node tools/perf/derive-bench.ts` times `getView`, `getLegalActions` and `applyAction` on late precon boards, `node tools/perf/precon-digest.ts` fingerprints whole precon games to compare two engine versions. Not part of any test run. |
| `tools/public` | `preflight.ts`: the check of the tracked files for what must not be in a public repository (run it before every push). |
| `tools/versions` | `bump.ts`: after a merge (`versions.yml`), raises the versions and regenerates the derive digests after an engine bump (`--plan` writes nothing); `guard.ts`: the CI check that a pull request leaves the versions and digests alone. |
| `tools/precon` | `pnpm precon:from-issue` and `pnpm precon:from-comment` (the snapshot of a precon issue and its decoding), `pnpm precon:snapshot`: the card-data snapshot of a precon, from the bulk file and a decklist of `decks/` (D-137). |
| `.claude/skills/deck-support` | The routine that builds a complete "deck support" issue from anyone, oldest first, when the token budget allows (D-251); `tools/corpus/check-issue.ts` and `.github/workflows/deck-support-triage.yml` decide whether the issue is complete. |
| `.claude/skills/family-support` | Builds one `corpus:families` family per pull request. |
| `.claude/skills/ai-coach` | On demand: reviews `ai-report` issues (the game log's "That was a dumb move" button), checks the move with `tools/ai/try-move.ts`, and turns a confirmed blunder into blunder-suite tests and a fix or an analysis (issue 627). |
| `.claude/skills/find-issue`, `.claude/skills/fix-issue` | find-issue reports one `possible-issue` per run; fix-issue takes one, reproduces it, fixes it with a test, opens a pull request and closes the issue after the merge, and runs find-issue when none is open. |
| `decks/` | Real decklists the owner supplies, one `.txt` per deck, for `pnpm corpus:decks`; `README.md` says how. |
| `docs/` | `SPEC.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `RULES_COVERAGE.md`, `CARD_SUPPORT_PLAYBOOK.md`, `CORPUS.md`, `rules/` (CR version record, bulletins). Working notes (status reports, build checklists, design drafts) are not kept in the repository: they live in the issue, the pull request description and its comments, and the git history has the earlier ones. |

All four packages are real. `docs/ARCHITECTURE.md` marks what is real and what is planned, and `docs/RULES_COVERAGE.md` lists rules by CR section. What mechanics exist is read from the code: `packages/engine/src/ast/types.ts` and `ast/features.ts`, and the parser rule files with their `examples`.

References in the docs and in code comments to `docs/STATUS.md`, `docs/progress/`, `docs/proposals/`, `docs/design/`, `docs/PRIOR_ART.md`, `docs/MECHANICS.md` and `docs/DECISIONS.md` (and a `D-nnn` number) point to notes that were removed in a cleanup of the repository. Read one with `git log --diff-filter=D -n 1 --format=%H -- <path>`, then `git show <that commit>^:<path>`.

## Codebase rules

- **Engine purity.** `packages/engine` has no DOM, network, timers, Node built-ins or randomness. It may import only itself and `zod`. Enforced by: tsconfig `lib: ["ES2023"]` with `types: []` (DOM, timer and Node globals do not type-check in `src`); dependency-cruiser rules that forbid Node built-ins, other packages and any npm package except `zod`; the Biome plugin below. Do not weaken any of these to make code compile.
- **Layering.** `engine` imports nothing from the repo. `cards` may import the engine. `ai` may import only the engine, and no npm packages or Node built-ins. `web` may import all packages. `pnpm lint` fails on a violation.
- **Public API only.** Every cross-package import goes through the target's `src/index.ts`. No deep imports, including from tests. The one exception is the scenario DSL, a test-only entry of the engine (`@commander-arena/engine/testing`) that only tests and e2e files may import.
- **One way to change state.** The engine's `applyAction(state, seat, action)` is the only mutation path. The UI and the AI use the same API. Manual adjustments, concede and auto-passes are ordinary actions in the action log. Never mutate state from the UI, the AI or a card override.
- **Who controls a permanent is derived.** Read it with `controllerOf(state, obj)` (`rules/control.ts`, D-189), never from `GameObject.controller` (the player the object entered under, and what a spell or ability on the stack has): a control-changing effect is a layer 2 effect and the field does not show it. `packages/engine/test/control-reads.test.ts` fails when a rule reads the field of an object directly.
- **No card-name special cases in engine code.** Card-specific data lives only in the engine's real-card fixtures, never in code, and goes through engine primitives.
- **Tests first for mechanics.** Write the failing scenario test, then the code. Scenario tests use the scenario DSL in `packages/engine/src/testing` (`scenario()`, `g.act(seat).cast(...)`, `g.expect...`), which drives everything through `applyAction`. Support is proven per grammar rule and primitive, not per card. Never mark a card supported without tests.
- **Determinism.** All randomness comes from the seeded PRNG stored in state; the AI has its own PRNG. Time comes in as an injected parameter. `tools/lint/no-nondeterminism.grit` bans `Math.random`, `Date.now`, `new Date`, `performance.now`, `localeCompare` and `toLocaleString` in `packages/engine/src` and `packages/ai/src`. Do not add suppressions. To ban another API, add a pattern to the plugin and a case to `tools/lint/nondeterminism.test.ts`.
- **Honesty about unsupported cards.** A card is supported or unsupported, never "partially". Text the engine does not understand is dropped entirely, never half-executed, and flagged to the player. Never guess at what a card does.
- **Never invent data.** No made-up card data, CR text or bulletin names or dates. If you could not fetch it, say so in the docs and mark it unverified. Test fixtures that are not real Scryfall data must say `SYNTHETIC` in the file.
- **Cite rules by number and title**, for example `CR 702.19b (Trample)`, in comments on non-obvious logic. Look rules up with `pnpm rule` instead of writing them from memory.
- **No stubs in supported paths.** No TODO placeholders, fake return values or "simplified" logic in code a supported feature can reach. Deferred work goes in `docs/ROADMAP.md`.
- **Dependencies and files.** Pin exact versions. Changing the stack needs the owner's approval, and so does a grammar DSL or a parsing dependency: the Oracle text parser is built from the repository's own combinator kit. Keep modules small and well named, under about 400 lines where practical.
- **Boundary rules are tested.** Adding or changing a rule in `tools/boundaries/rules.cjs` needs a failing case in `tools/boundaries/boundaries.test.ts`.
- **Style.** Biome formats and lints: single quotes, semicolons, 100 columns, no `any`, no non-null assertions, no unused imports or variables.

## Documentation duties

| Document | Update when |
| --- | --- |
| `docs/ARCHITECTURE.md` | A module, a type that crosses packages or a data flow changes; never for a card or a deck. |
| `docs/ROADMAP.md` | A known limit is found (one line) or fixed (delete the line). |
| `docs/RULES_COVERAGE.md` | The status of a rule changes (edit its row). |
| `README.md` | User-facing behavior changes. |
| `docs/SPEC.md` | With the human's approval. Never for screens. |

There is no decision log. A choice that binds future work (an architecture or stack choice, a policy, a deliberate deviation from the CR or the SPEC) is written in the document that covers its subject: this file, the SPEC, `ARCHITECTURE.md`, `ROADMAP.md` or `RULES_COVERAGE.md`, with one sentence of why. How one card or one rule is built goes in the pull request and in a comment that cites the CR rule.

**What a card or deck pull request may write in `docs/`.** Two things only: the status of a row of `docs/RULES_COVERAGE.md` when rules support changes (edit the row, or add one row; never a section for a deck, a group or an issue), and one line of at most 40 words in `docs/ROADMAP.md` (section "Unread wordings and small limits") for each new known limit, deleted in the change that fixes it. No lists of files, tests or AST nodes, no rule text, no account of how the card was built: the diff and the pull request description hold that, and the code is the reference for what exists (`ast/types.ts`, `ast/features.ts`, the parser rule files with their `examples`). `tools/docs/docs.test.ts` holds a word ceiling for each document: at the ceiling, cut something; do not raise it.

Do not write a test count into any document; it goes stale. Say how to run the checks instead.

## Git workflow

- One branch and one pull request per task (a deck, a fix, a feature), named for it (`support-niv-mizzet`, `fix-auto-mana`). A branch that needs the changes of a pull request that is not merged yet is cut from that pull request's branch, and the pull request says "stacked on #N". Merge to `main` only after all checks pass. `main` is always deployable.
- Never push to `main` directly.
- Workflow actions are pinned to commit hashes, with the version tag as a comment: the repository is public and a moved tag would run unreviewed code with the repository's token.
- A pull request never changes `ENGINE_VERSION`, `PARSER_VERSION` or `derive-digest.expected.json` (CI fails it, `tools/versions/guard.ts`): every two open pull requests that did conflicted on them. After each merge, `.github/workflows/versions.yml` runs `tools/versions/bump.ts`, which raises a version when its package's `src/` changed since the last bump and regenerates the digests after an engine bump, then commits that to `main` itself, with no pull request. A pull request does commit the golden card files of the cards it changes, for review (`docs/CARD_SUPPORT_PLAYBOOK.md` step 9). A changed digest only prints a note; a refactor meant to keep behaviour must pass with `DERIVE_DIGESTS_STRICT=1`.
- Optional: a pull request may add one Magic joke of your own, as a new file in `apps/web/src/jokes/` (its `README.md` has the rules). At most 366: at the cap, also delete the joke you judge the weakest. The start screen shows one at random.
- Commit messages: a short imperative subject, then a body that says why. Attribution trailers are added by the harness; do not hardcode a model name.
- Do not rewrite history that others may have pulled. A conflict is resolved by merging `main` in; a conflict in a generated file (a golden card file) by merging and regenerating it with the repository's command, never by hand.
- The GitHub tool that opens a pull request appends a footer with a link to the private session to its description, and this repository is public: edit the description right after creating the pull request, to remove that line (the edit stays removed), and keep session links out of commits and comments.

## Card support

The procedure for adding support for a card is `docs/CARD_SUPPORT_PLAYBOOK.md`. In short: research the card and its rulings, classify the gap (T template, P primitive, K keyword, S subsystem, O one-off override), write tests first, implement the general fix, run the checks of your change (the full suite runs every night on GitHub), then record only what the documentation duties above allow. An S-class gap needs a proposal (a comment on the issue) and the human's approval first.

## Network

Cloud sessions run under an organization-managed network policy: `api.scryfall.com`, `*.scryfall.io`, `magic.wizards.com` and `media.wizards.com` are blocked, npm works, and only an admin can change it. Work that needs those hosts (`pnpm rules:fetch`, later `pnpm coverage:cards`) is run by the owner on a local machine and the result is committed or pasted. The CR text is not in the repository (D-246): a cloud session gets it from the owner's private repository `pliniosilveira/commander-arena-rules` (attach it with `add_repo`, clone it, then `pnpm rule --file <clone>/comprehensive-rules.txt` or `COMMANDER_ARENA_CR_FILE=<clone>/comprehensive-rules.txt`; never copy its files into this repository), or from a copy the owner provides; without it, do not write rule text from memory: cite a rule only as far as the code, the docs already do, and say when a rule could not be checked. The tests that read it skip without it. One lawful way to read Scryfall from a cloud session: the workflow `Scryfall lookup` (D-294), started by hand or by the agent with a path such as `cards/named?exact=Sol+Ring` or `cards/<id>/rulings`, runs on a GitHub runner and prints the answer in its log. Otherwise do not work around a block, and do not substitute invented data for data you could not fetch.
