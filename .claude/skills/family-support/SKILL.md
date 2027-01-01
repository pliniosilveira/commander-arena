---
name: family-support
description: Add support for one family of unsupported cards from `pnpm corpus:families` (one grammar gap or one missing engine feature shared by several cards): pick the family, build it with tests, open one pull request, and measure how many cards it unlocked. On demand only. Use when asked to run the family-support routine, to build the next family or keyword batch, or to accelerate card support by family.
---

# Family support routine

`pnpm corpus:families` groups the unsupported cards' unparsed abilities into families: one grammar gap or one missing engine feature each. This routine takes **one batch per pull request**: as many families as it takes for the pull request to make **at least 10 cards** fully supported, so the work is batched by what the cards share instead of by deck. Keywords came first (horsemanship, soulshift, modular, fading, rampage, ingest, renown); the same method fits any family of 3 or more cards.

It never merges: the owner merges. It is not scheduled yet; run it when asked.

## Step 0: start clean

1. `git fetch origin main`, then branch from it: `support-<family slug>` (a keyword: `support-<keyword>`). A branch that needs an unmerged pull request is cut from that branch and says "stacked on <owner/repo>#N"; after the squash merge, cherry-pick onto a fresh branch from `main` instead of merging.
2. Read `AGENTS.md` and `docs/CARD_SUPPORT_PLAYBOOK.md`. Rules text: attach the owner's rules repository (`add_repo`, read), then `export COMMANDER_ARENA_CR_FILE=<clone>/comprehensive-rules.txt` and use `pnpm rule <number>`. Never write rule text from memory.
3. Get the Scryfall bulk file: `pnpm corpus:families --download` works when the network allows `api.scryfall.com` and `data.scryfall.io` (the file lands in `.cache/corpus/`); otherwise ask the owner for the file. Never invent card text; a family you cannot read the real lines of is not built.

## Step 1: pick the family

1. Run `pnpm corpus:families --file <bulk file>` (about 2 minutes; run it in the background, it is slower than a foreground command's limit). Keep `reports/families.json` as the "before" copy.
2. Take the next family by `stepByCards` (the order of cards that become fully supported, which grows the supported share faster than the popularity order). Prefer families of **3 or more cards**; 6,000 of 8,000 families are one card, which only a grammar rule or a one-off gets. **Target at least 10 newly supported cards per pull request.** When the next family has fewer, add the next ones (nearest in the same area of the code first: one trigger file, one effect file, one condition list) until the batch adds up to 10 or more. Count only cards the batch fully supports, not cards that keep a second unread wording. Each family keeps its own tests, and each is measured; the pull request description lists them. If the families at hand cannot reach 10 without an S-class gap, stop at the largest batch you have and say why.
3. Read the family's real lines (`examples`, `topCards`) and the full text of its cards in the bulk file. The report's class (`T?`, `P`, `K`, `engine-unnamed`) is a guess: check it against the engine (`packages/engine/src/ast/types.ts`, `ast/features.ts`, the parser rule files with their `examples`) before you rely on it.
4. Classify: T template, P primitive, K keyword, S subsystem, O one-off (`docs/CARD_SUPPORT_PLAYBOOK.md`). **An S-class family is not yours to build without approval**: write the proposal (rules, engine changes, risks, tests, cost) in your reply to the owner and stop. A card that is costly is built later, never declared out of scope (D-317).
5. Say which family you took, how many cards, and what the leftover wordings of those cards need, before you build.

## Step 2: build it, tests first

- **Find the nearest sibling and mirror every hit.** For a keyword that expands to a trigger, `grep -rn "'<sibling>'" packages apps --include=*.ts --include=*.tsx` for the nearest existing keyword (soulshift, modular, fading, rampage, renown) and add yours at each hit. For a designation like renowned, mirror `monstrous`. The files, in order:
  - Engine: `ast/types.ts` (the union), `ast/features.ts` (the list and the table), `ast/validate-keywords.ts` (a numbered keyword or a parameterless one), `rules/derive-keywords.ts` (the expansion to existing triggers and effects), `rules/enters.ts` ("enters with counters"), `rules/combat-legality.ts` (evasion), the synthetic fixtures (`src/cards/fixtures/synthetic-keyword-batch.ts`). A new event, trigger, condition or effect also touches `state/events.ts`, `rules/triggers.ts`, `rules/conditions.ts`, `rules/static-conditions.ts`, `rules/effects.ts`, `ast/validate*.ts`, `ast/supported.ts` and `view.ts`.
  - Parser (`packages/cards/src/convert/parser/`): `rules/keyword/numbered.ts` or `vocabulary.ts`, `lower/abilities.ts` (three lists), and for a new trigger or condition wording the rule file plus its registration and the lowering.
  - AI and web: `casual-evasion.ts` and `heuristic-card-traits.ts` for evasion; `apps/web/src/ui/board/keywords.ts`; `block-reasons.ts`; `game/describe.ts`, `trigger-text.ts`, `condition-text.ts` and `ui/decisions/ability-label.ts` for a new event, trigger, condition or effect.
- **Pinned tables fail on purpose when you add a kind; update them, never loosen them:** `engine/test/ast-supported.test.ts` (keyword list, sample AST map, trigger list), `ast-features.test.ts`, `face-down-hidden.test.ts` (view fields and events), `scenario-xx-attached-host-type.test.ts` (grantable keywords), `cards/test/convert-parser.test.ts` (rule ids, in registration order), `cards/test/parser-registry.test.ts` (an embedding for each rule), `apps/web/test/trigger-text.test.ts`.
- **Tests first.** A scenario test in the scenario DSL (`packages/engine/test/scenario-xx-<name>.test.ts`) and a parser test (`packages/cards/test/convert-grammar-<name>.test.ts`). Fixtures that are not real Scryfall data say `SYNTHETIC`. Advance with `g.advanceTo(step, { turn })` (a scenario starts on turn 3; seat 0's next turns are 5, 7, ...); `g.passAll()` can run past the step you want. A "may" trigger asks for targets first, then `confirmOptional` (`test/keyword-trigger-helpers.ts`, `settle`). Then run **one mutation check per mechanic** on a scratch copy (remove the guard, break the count) and confirm a test fails; revert it.
- **A real engine bug found on the way is fixed at the source, with the test that found it** (batch 2 found that `readsTriggerSubject` ignored an amount that reads the trigger subject).
- **More than one opponent.** No card assumes a single opponent: "each opponent", "defending player" and the like go through the seat primitives (`docs/MORE_OPPONENTS_INVESTIGATION.md`).
- **Honesty.** A card is supported or unsupported, never partially; text the engine does not understand is dropped whole. Never mark a card supported without a test.
- **Never** change `ENGINE_VERSION`, `PARSER_VERSION` or `derive-digest.expected.json` (CI fails it; `versions.yml` does it after the merge). Do not add a new engine feature just to make one card pass when a primitive that exists does it.

## Step 3: check

Long commands run past a foreground limit; start them in the background and wait for the notification.

1. `pnpm format`, then `pnpm typecheck` (about 3 minutes), `pnpm lint`, `pnpm build`.
2. `pnpm test:focus -- <your tests> tools/docs` before the pull request. Not `pnpm test:pr`: the pull request's CI runs it. The golden files of the cards you changed are regenerated the way `docs/CARD_SUPPORT_PLAYBOOK.md` step 9 says, once, as the last commit, after merging `main` in.
3. **Docs, only what `AGENTS.md` allows:** the status of a row of `docs/RULES_COVERAGE.md` (edit or merge into an existing row; it sits near its word ceiling, so trim a word elsewhere rather than raise it) and one line in `docs/ROADMAP.md` for a new known limit. `tools/docs/docs.test.ts` holds the ceilings; never raise one.

## Step 4: the pull request

- Push the branch (never `main`) and open the pull request with the REST API: `gh api repos/<owner>/<repo>/pulls -f title=... -f head=... -f base=main -F body=@<file>` (`gh pr create` uses GraphQL and is refused). A commit message and a pull request description carry no model name and no link to a private session (the repository is public); retry a commit that a hook refused for that without the trailer.
- Description: what the family is and how many cards, what the pull request adds, what is not in it and why, the checks you ran and the ones you did not (the AI soak and the web e2e tests run nightly), and "stacked on #N" when it is.
- Subscribe to the pull request's events (`subscribe_pr_activity`) and fix red CI at its root; never skip or loosen a test. Do not merge.

## Step 5: measure

After the build, run `pnpm corpus:families` again on the same bulk file and compare with the "before" copy: the unsupported count (cards newly supported) and the leftover families of those cards. Report both to the owner: the number is the point of the routine. A family whose cards stay blocked by something else says what blocks them (often a second wording on the same card), and that becomes the next family's note, not a promise.

## Limits

- One batch per pull request: families grouped to reach at least 10 newly supported cards (never a lone family of 4 or 5 cards). Do not widen it past what it takes to reach 10, and keep the batch to wordings you can test in one pull request.
- An S-class gap, a new dependency, a grammar DSL or a change to the SPEC needs the owner's approval first.
- If a family's real lines cannot be read (no bulk file, no network), say so and stop; never build from a guess of the card text.
