# Corpus and coverage tooling: how to run it

Purpose: measure how much of the format the parser supports and rank what to teach it next (SPEC 7.3 and A21, D-057). The real run needs Scryfall's bulk host, which the cloud sessions cannot reach, so the owner runs it locally and commits the reports; the numbers live in `reports/`, never in prose. The tests of the tool run offline against a SYNTHETIC corpus.

## Run it (local machine, Node 22, after `pnpm install`)

First run, one command (downloads, analyses, writes everything, records the first baseline):

```sh
pnpm coverage:cards --download --update-baseline
```

What the download does: `GET https://api.scryfall.com/bulk-data` (with `Accept: application/json` and a `User-Agent` naming this project), picks the `oracle_cards` entry and streams its `jsonl_download_uri` to `.cache/corpus/oracle_cards-<updated_at>.jsonl.gz` (gitignored). The file is gzipped JSON Lines, about 25 MB compressed (D-048). A second `--download` for the same `updated_at` reuses the cached file.

Later runs on a file you already have, no network:

```sh
pnpm coverage:cards --file .cache/corpus/oracle_cards-<updated_at>.jsonl.gz
pnpm corpus:templates --file .cache/corpus/oracle_cards-<updated_at>.jsonl.gz   # backlog only
pnpm coverage:cards --file <file> --check             # compare with the baseline, write nothing
pnpm coverage:cards --file <file> --update-baseline   # also rewrite the baseline
```

`--file` takes gzipped JSON Lines (`.jsonl.gz`), plain JSON Lines (`.jsonl`) or a JSON array (`.json`); the form is recognised from the content. Other options: `--all` (keep every card, not only Commander-legal ones), `--out <dir>` (default `reports/`), `--cache-dir <dir>`, `--max-templates <n>` (templates kept in `templates.json`, default 1000), `--help`.

Expected cost: reading is a stream, so memory does not grow with the file; about 0.6 ms per card for the import was measured on a 30,000-card SYNTHETIC file, so expect on the order of 30 seconds to a minute and a few hundred MB of memory for the real file (an estimate, not yet measured on real data).

Exit codes: 0 done; 1 `--check` found a drop; 2 bad arguments, unreadable input or no baseline.

## The weekly published numbers (D-410)

The `Coverage report` workflow runs every Monday (and on demand from the Actions tab) on a GitHub runner, which can reach Scryfall. It runs `pnpm coverage:cards --download --out .coverage --update-baseline`, then `node tools/corpus/coverage-badge-cli.ts` turns the new baseline into a site (badge JSONs for shields.io, `coverage.svg`, `index.html`, `backlog.txt`) that it deploys to GitHub Pages; the README draws its badge from there. The committed `reports/` are not touched.

## Issues for the Archidekt precons (the workflow `Precon issues`, D-562)

Started by hand from the Actions tab. It reads https://archidekt.com/commander-precons, checks every deck against the engine on the runner (which can reach Archidekt and Scryfall) and opens one issue per deck: "deck support <name>" when a card is unsupported, "precon <name>" when the engine already runs the deck. Every issue also asks for the deck to be added to the ready-made decks. It opens the issues unless `dry_run` is ticked: then the job summary lists the issues it would open and the artifact `precon-issues` holds the decklists and the issue texts. It compares each deck with the precons of the branch it runs on (`apps/web/src/precons/snapshots/`, `main` for a normal run; the same deck shares four fifths of its card names): a deck the app lacks gets a "deck support" or "precon" issue that asks for it to be added as a ready-made deck, a deck the app has with another list gets an "update precon <name> (list <hash>)" issue with the cards to add, remove and change, and a deck with the same list gets nothing. An issue is never opened twice (the title or the `precon-issues:` marker in its body is already there); a list that changes again gets a new issue. `limit` reads only the first decks and `ids` reads the given Archidekt deck ids instead of the page. A title that already exists is never opened again.


## Printings of the precons (the workflow `Precon printings`)

Started by hand. For each precon of the app that is the same deck on Archidekt (same cards and counts), it rewrites the `decklist` of the snapshot with the set and number Archidekt names for each card, so the deck screen, the deck lists and the board draw each card, the commander included, in the printing the deck names. It never touches the stored card data, leaves a deck with another list alone and lists it in the log, and pushes the result to the branch `precon-printings-<run id>` (a pull request from it is opened by hand, after one more real commit, because a push by the workflow does not start the checks).

## Families, the work list (`pnpm corpus:families`)

`templates.json` ranks exact wordings, and almost every unread wording belongs to one card, so counting by text plateaus quickly. `pnpm corpus:families --file <bulk>` (or `--download`) groups the unparsed abilities of the unsupported cards into families instead: a grammar gap (the pipeline's `closestRule` plus the first words the grammar stopped at, with colours, basic land types, numbers and players normalised) or one missing engine feature (`needs`). It writes `reports/families.md` (the unlock order, the heaviest families, the cards blocked by a reason that no family fixes) and `reports/families.json` (every family with its real lines and cards, for the routines; git ignores both).

Two unlock orders are greedy, one by popularity weight and one by number of cards: each step is the family that, with the steps above it, completes the most; a card with two families counts only when both are fixed. A rollup by grammar area shows how much of a rule's cards is a long tail of one-off wordings (a family of fewer than three cards) against batchable phrases. The class column is a first guess (T?, P/K/S) from the diagnosis; the playbook's step 3 decides. Offline, the command needs a Scryfall-shaped file, so the owner or a runner runs it on the real bulk file; the tests use SYNTHETIC cards.

## Replaying templates.json offline (`pnpm corpus:replay`)

`pnpm coverage:cards` needs Scryfall's bulk file, which the cloud sessions cannot reach. `reports/templates.json` (the owner's run) keeps the 1,000 heaviest unparsed shapes, each with one real Oracle example line. `pnpm corpus:replay` runs the current parser over those example lines and writes `reports/template-replay.md`, so the next grammar work can be chosen without a new bulk file. It needs no network and reads no card data other than `templates.json`.

```sh
pnpm corpus:replay                                   # reports/templates.json -> reports/template-replay.md
pnpm corpus:replay --file <templates.json> --out <report.md>
```

How it classifies a line (`tools/corpus/replay.ts`): the example is parsed with `parseFaceText`, the converter's own entry, as the only ability of a SYNTHETIC face. The result is `read` (the grammar reads it and the lowering needs no feature that `SUPPORTED_FEATURES` lacks), `notRunnable` (read, but the missing engine features are listed), `unboundReference` (read, but a pronoun had nothing to mean) or `unrecognised` (no rule reads it; the report gives the closest rule and where reading stopped). The real card type is not known, so it is not guessed: the line is tried in a creature, an Equipment, an Aura, a Vehicle and an instant face (the faces that Equip, "equipped", "enchanted", Crew and spell text need) and counts as read when any of them reads it. Card-level checks (layout, printed values, `validateCard`) are excluded by construction.

The report is an ability-level ESTIMATE, not card coverage: a card needs all its abilities read, and the cards of two shapes overlap, so the summed weights and cards are not card counts. It is deterministic (no timestamps; the header repeats the `source` and `parserVersion` of `templates.json` and the current `PARSER_VERSION`). Regenerate it after the grammar or `SUPPORTED_FEATURES` changes. After the first line it lists the top 150 unread shapes by weight, then groups the unread ones by closest rule and by missing feature: the work order.

## Per-deck coverage (`pnpm corpus:decks`)

M9 asks for at least two precons built only from supported cards. This command says, for each decklist you give it, how much of the deck the engine fully supports, which cards block it and what it would take to fix them. It reads the bulk file like the other commands (no network) and needs real decklists, which the owner supplies (the five precons in `decks/` so far).

```sh
pnpm corpus:decks --file .cache/corpus/oracle_cards-<updated_at>.jsonl.gz --deck decks/<name>.txt --deck decks/<other>.txt
pnpm corpus:decks --file <file> --deck decks/            # a folder stands for its .txt files
pnpm corpus:decks --file <file> --deck <decklist> --out <report.md>
```

Options: `--file` (required; `.jsonl.gz`, `.jsonl` or a `.json` array, as everywhere), `--deck` (required, repeatable: a decklist file or a folder of `.txt` files), `--out <file>` (the report FILE, default `reports/decks.md`). It never downloads and takes none of the other options. Exit codes: 0 done (also when a deck is not fully supported: that is the report, not a failure); 2 bad arguments, an unreadable decklist or bulk file, two decks with the same name, or a bulk file with no readable card.

Supplying decklists: put one export per deck in a `decks/` folder at the repository root, one `.txt` file each; the file name (without the extension) is the deck's name in the report. Arena, MTGO, Moxfield and Archidekt text exports work (the decklist parser of `packages/cards`, with quantities and the Commander section; see `decks/README.md`). Copy the list from the source site, never retype it from memory.

How it works (`tools/corpus/decks.ts`): only the commander and main deck count (sideboard, maybeboard and companion lines are reported as not counted). Names are matched as deck import matches them: case, quotes and dashes normalised, a double-faced or split card found by its front-face name or its full name (D-048). Every card then goes through the same `importCard` that `pnpm coverage:cards` uses; the status and the reasons are the pipeline's, nothing is re-implemented. A card the bulk file does not have under that name is listed as UNRESOLVED and counts as not supported; it is never guessed. A card is blocked by its unparsed ability shapes (normalised as in `reports/backlog.md`: numbers as N, mana costs as {M}) and by its other reasons (layout, card type, printed values, validation).

The stdout summary has one line per deck. The Markdown report is deterministic (decks sorted by name, no timestamp; the header repeats the bulk file name and the parser version) and holds:

- A table of the decks: cards by quantity and unique, supported cards and share both ways, FULLY SUPPORTED (every card supported, basic lands and the commander included, every name resolved, every line read) and the commander line.
- The blockers across the decks, ranked by the distinct cards of these decks each one blocks: the cheapest next engine slice to unlock a deck comes first. "Solo" counts the cards whose only blocker is that row (learning it makes them supported) and names them per deck; "What it takes" is the pipeline's diagnosis (the closest grammar rule, or the engine features missing when the text is read but not runnable).
- Per deck: the status and shares, the commander, how many blockers clear the deck, the lines that could not be read, the UNRESOLVED names and the unsupported cards, each with its blockers and the number of other decks of the run that have a card with the same blocker.

## Precon snapshots (`pnpm precon:snapshot`)

The web app plays only real precons (D-137), and a precon is a decklist of `decks/` plus a snapshot of the card data of its cards, so "Quick start" works offline (SPEC 6.2, 15 M9; A16 allows committing precon snapshots; card images still load from Scryfall). The sandbox cannot reach Scryfall, so the owner generates a snapshot from the bulk file already on their machine:

```sh
pnpm precon:snapshot --file .cache/corpus/oracle_cards-<updated_at>.jsonl.gz --deck decks/<name>.txt --id <id> --name "<display name>" --blurb "<one sentence>"
```

It writes `apps/web/src/precons/snapshots/<id>.json` (`--out <dir>` changes the folder) and commits nothing: review the file and commit it. The file holds the id, the name, the blurb, the bulk file's base name (`source`), the decklist text exactly as given and the stored cards of the list in the format of the import cache (`StoredCard`, SPEC 6.2: faces, image URIs, color identity, Commander legality and so on, but no `fetchedAt` and no whole Scryfall objects). It is deterministic: fixed key order, cards sorted by name, no timestamp, so the same inputs give the same bytes and a refresh shows up as a clean diff.

Names are matched as `pnpm corpus:decks` matches them (the same code): case, quotes and dashes normalised, a double-faced or split card found by its front-face name. A name no card of the file matches, or a decklist line the parser cannot read, is listed and the command exits 1 without writing anything. Exit 2 is a usage, file or empty-deck error. A card the engine cannot fully run, or a deck that breaks the Commander rules, is only a warning here: the web app refuses to start such a precon, and a test over the shipped snapshots fails until the list is fixed.

A precon issue (the "Precon issues" workflow writes them) needs none of this by hand (D-608): the `Deck support triage` workflow runs `pnpm precon:from-issue --body <issue> --download` on a runner, which can reach Scryfall, and posts the snapshot, compressed and encoded, in a comment of the issue. The id and the name come from the issue; the blurb is "A Commander precon led by <commander>." for a new precon and the one the app has for an update. The deck-support routine decodes it with `pnpm precon:from-comment` into its pull request, with the decklist, once every card is supported.

Without any snapshot the menu says "No precon is installed yet" and Start is disabled. The generated snapshot of the Zombies deck (`--id zombies`) is what the web app's sample deck and its menu entry come from.

## The golden corpus (`pnpm corpus:extract`)

`packages/cards/test/fixtures/corpus/golden.jsonl` holds real cards, one JSON object per line (name, oracle id, faces with mana cost, type line and Oracle text, source), and `golden/`, one file per card, what the parser does with each (D-066). CI runs it without network access. It starts with the text already in the repository: the engine's real-card fixtures (hand-written from Oracle text, `source` says so, no oracle id) and the Korvold request. To add real cards, put their names in a text file (one per line, `#` for comments) and run, where Scryfall's bulk file is available:

```sh
pnpm corpus:extract --file .cache/corpus/oracle_cards-<updated_at>.jsonl.gz --names <names file>
pnpm corpus:extract --file <file> --names deck.txt --acceptance   # the cards of your own deck
UPDATE_GOLDEN=1 pnpm exec vitest run packages/cards/test/golden.test.ts   # then review the diff of golden/
```

A card already in the file (same oracle id) is replaced by the fresh data; names not found in the bulk file are listed and the exit code is 1. Cards are split 75/25 into training and hold-out by the last hex digit of the oracle id (`0` to `b`, `c` to `f`); acceptance cards are outside the split. The test prints training and hold-out coverage; a hold-out share more than 5 points under training means rules are being written to examples, so widen rules instead of adding them.


### Reading one page of Scryfall from a cloud session (D-294)

The workflow `Scryfall lookup` (Actions, Run workflow, or the agent through `actions_run_trigger`) takes one API path, for example `cards/named?exact=Sol+Ring`, `cards/tfrf/4` or `cards/<id>/rulings`, makes one GET from a GitHub runner (which can reach Scryfall; a cloud session cannot) and prints the answer in the job log and the job summary. Only `cards/`, `sets/`, `catalog/` and `symbology` paths are accepted, with a small set of characters and no `..`; it has no secrets and runs no repository code. It must be on `main` to be started.

### Cards from a support issue (`pnpm corpus:from-issue`)

A support issue opened with the import screen's "Ask for support on GitHub" button carries the deck's unsupported cards as golden records, as the player's browser received them from Scryfall, in a collapsed "Card data for the golden corpus" block (gzip, base64url; D-245). Save the issue's description to a file and run:

```bash
pnpm corpus:from-issue --body issue-144.md --issue 144
UPDATE_GOLDEN=1 pnpm exec vitest run packages/cards/test/golden.test.ts   # then review the diff of golden/
```

The cards are added as acceptance cards (a card already in the file, same oracle id, is replaced), with the source "app import (Scryfall API), issue #144". No bulk file and no network are needed, so a cloud session can do it from the issue alone.

### An issue with no card data of its own (D-290)

A report pasted without the data block (for example only the template report, with its `cards:` lines) is still built when its names can be read. The deck support workflow, whose GitHub runner can reach Scryfall, fetches the cards (`pnpm corpus:fetch-card-data --body issue.md --out card-data.md`, through the app's own Scryfall client, the melded faces of meld cards included) and posts them as one comment of `github-actions[bot]` that starts with `<!-- deck-support-card-data -->` and carries the sha256 of the description. `pnpm corpus:check-issue --body issue.md --card-data card-data.md` is then the check that counts, and the cards are added with `pnpm corpus:from-issue --body card-data.md --issue <number> --fetched` (source "deck-support workflow (Scryfall API), issue #N"). The decklist, the template report and the build line are `notes` when missing: the cards can be built without them, the deck as a whole cannot then be checked. A name Scryfall does not find exactly, or finds only by a fuzzy match, stops the fetch: nothing is guessed.

The workflow checks an issue when it is opened or edited. To check one that already exists (opened before the workflow, or checked under older rules) without editing it: Actions, "Deck support triage", Run workflow, with the issue number (D-292; only people with write access can).

## What each report says

All files are written to `reports/`, are deterministic (two runs over the same file are identical) and carry no timestamps; the first line says which file, how many cards and which parser version.

- `reports/coverage.md`: the supported count and share of all Commander-legal cards, of the top 3,000 and 4,000 by `edhrecRank` (cards without a rank are excluded from those rows, and the report says how many); the names of the unsupported cards of the top 4,000 (also in the log of every run); the unsupported cards by reason (unparsed abilities, layout, card type, `*` power or toughness, fixture mismatch, other); the 20 most common failure shapes; where parsing stopped; the malformed lines skipped.
- `reports/backlog.md`: the ranked work order. Each unparsed ability is normalised to a shape (numbers as N, mana costs as {M}); a shape's weight is the sum of `1 / edhrecRank` over the distinct cards it blocks (a card without a rank weighs 0.00001, the weight of rank 100,000). Each entry shows the cards blocked, the weight, one example text and the first ten card names, most popular first. The first section lists the shapes that are the only blocker of some cards (no other unparsed ability, no other reason): learning that one shape makes those cards supported, so those are the ones worth doing first.
- `reports/templates.json`: the same ranking for tools (`template`, `cards`, `weight`, `abilities`, `example`, `topCards`, `soloCards`, `soloWeight`), capped at `--max-templates`.
- `reports/coverage-baseline.json`: the supported counts (top 3,000, top 4,000, all) and the population sizes. `--check` exits 1 when a supported count is below the baseline. It compares counts, not percentages, because a newer bulk file adds cards and lowers a percentage without any regression. When the run reads the same bulk file as the baseline (the same `source`, the file's base name), no count may drop. When the bulk file differs, only the `all` count can fail the check: the top lists are chosen by EDHREC rank, which changes between bulk files, so a drop there is printed as a `WARNING` that names both files and asks you to refresh the baseline (`--update-baseline`), and the exit code stays 0. The daily CI run (D-090) downloads a fresh bulk file, so it normally runs in this second mode. A pull request that changes only `apps/web` and Markdown skips the run (`tools/test/scope.ts`).

## Pasting the results back

Commit only `reports/templates.json` and `reports/coverage-baseline.json` (small, and tools and tests read them). The markdown reports are regenerated by the commands and are not committed (git ignores them); the weekly `Coverage report` workflow publishes the numbers. To share one by hand, paste into the chat:

1. The "Supported share" and "Why cards are unsupported" parts of `reports/coverage.md`.
2. The first 15 entries of both sections of `reports/backlog.md`.
3. The `Generated from ...` line of each file, so the data's age is known.

The bulk file itself stays in `.cache/` and is never committed. After each slice of M5, rerun `pnpm coverage:cards --file <same file> --check` and then `--update-baseline`: progress is the change in those numbers.

## Token image search audit

Queries use `layout:token` to select standalone token cards (D-495); a double-faced printing of the same token can otherwise make `unique:cards` return an extra result. The original Sai Thopter query returned both Servo // Thopter and Thopter; adding the layout filter returned one Thopter with image files, verified on a GitHub runner on 2026-11-14.

The **Coverage** workflow's manual `token_art` input also audits image searches for token definitions found in the precon snapshots and golden corpus, including tokens made by nested abilities. Results are JSON lines in the job log: `total: 0` and `total > 1` both mean the browser keeps the drawn frame. Runtime-dependent copies and P/T are counted separately, not guessed. This is an image audit, never card-support coverage.

`node tools/corpus/token-art-cli.ts --dry-run` lists the queries offline. Without `--dry-run` it contacts Scryfall through the existing rate-limited queue; run that only where Scryfall is reachable (the owner or a GitHub runner). It stores neither images nor card answers and changes no snapshots.

[Runner audit 43591927316](https://github.com/pliniosilveira/commander-arena/actions/runs/43591927316), 2026-11-14: Thopter and Treasure each matched one card. The queries for white 3/3 and 4/4 flying Angels, blue 2/2 flying Bird, red 4/4 flying Dragon, Pest, Rogue, white 1/1 Soldier and black 2/2 Zombie still returned multiple matches and keep the drawn frame. These are image-search results, not rules-support failures or coverage numbers; the complete per-query results are in the job log.

Zombie follow-up (D-496): the plain black 2/2 Zombie query now matches the complete type line and excludes Oracle text when the definition has no abilities. This rejects the enchantment and decayed variants. [Lookup 43593391889](https://github.com/pliniosilveira/commander-arena/actions/runs/43593391889) verified one matching Zombie with image files on 2026-11-14; the preceding audit's Zombie ambiguity describes the older query.

## Notes for developers

- The scripts run under plain `node` (`node tools/corpus/cli.ts`). The packages are written for a bundler, so `tools/corpus/register.ts` installs a small resolution hook first (see `docs/ARCHITECTURE.md`, "Corpus and coverage tooling"). Tests run through Vitest and the synthetic fixture is written to a temporary directory in the test (`tools/corpus/synthetic.ts`; its ability texts use invented words so no grammar rule can ever read them).
- `pnpm exec vitest run tools/corpus` runs the tests, including one that starts the real entry point in a child process.
