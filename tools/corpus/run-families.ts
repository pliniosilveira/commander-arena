// `pnpm corpus:families`: the bulk file in, reports/families.md and reports/families.json out.

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { analyzeFile } from './analyze.ts';
import type { Options } from './args.ts';
import { downloadOracleCards } from './download.ts';
import { type Blocker, buildFamilies, type FamilyCard } from './families.ts';
import type { Deps, Io } from './main.ts';
import { renderFamilies, renderFamiliesJson } from './render-families.ts';
import type { CorpusResult } from './types.ts';

/** The unsupported cards of a run as the families read them. */
export function familyCards(corpus: CorpusResult): FamilyCard[] {
  const ranks = new Map<string, number | null>();
  for (const record of corpus.cards) ranks.set(record.name, record.rank);
  return corpus.unsupported.map((card) => ({
    name: card.stored.name,
    rank: ranks.get(card.stored.name) ?? null,
    blockers: card.support.unparsed.map(
      (u): Blocker => ({
        text: u.text,
        closestRule: u.closestRule,
        reason: u.reason ?? 'unrecognised',
        needs: (u.needs ?? []).map(String),
        stoppedAt: u.stoppedAt,
        reference: u.reference ?? '',
      }),
    ),
    otherReasons: card.support.reasons,
  }));
}

export async function runFamilies(options: Options, deps: Deps, io: Io): Promise<number> {
  let file: string;
  try {
    file =
      options.file !== undefined
        ? path.resolve(options.file)
        : await downloadOracleCards({
            cacheDir: path.resolve(options.cacheDir ?? path.join(deps.repoRoot, '.cache/corpus')),
            ...(deps.fetch === undefined ? {} : { fetch: deps.fetch }),
            log: (message) => io.out(message),
          });
  } catch (error) {
    io.err(`error: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
  io.out(`Reading ${file} ...`);
  let corpus: CorpusResult;
  try {
    corpus = await analyzeFile(file, { all: options.all });
  } catch (error) {
    io.err(`error: cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
  if (corpus.cards.length === 0) {
    io.err('error: no card could be analysed; is this the oracle_cards bulk file?');
    return 2;
  }
  const report = buildFamilies(familyCards(corpus));
  const outDir = path.resolve(options.out ?? path.join(deps.repoRoot, 'reports'));
  await mkdir(outDir, { recursive: true });
  for (const [name, text] of [
    ['families.md', renderFamilies(corpus, report)],
    ['families.json', renderFamiliesJson(corpus, report)],
  ] as const) {
    await writeFile(path.join(outDir, name), text);
    io.out(`wrote ${path.join(outDir, name)}`);
  }
  const last = report.steps.at(-1);
  io.out(
    `${report.unsupportedCards} unsupported cards in ${report.families.length} families; ` +
      `the first ${report.steps.length} steps complete ${last?.totalCards ?? 0} cards.`,
  );
  return 0;
}
