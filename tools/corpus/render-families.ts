// reports/families.md (for people) and reports/families.json (for the card support routines):
// the families of families.ts as deterministic text. No clock; sorted by value, then by text.

import { BATCH_MIN, type Family, type FamilyReport, type Step } from './families.ts';
import { cell, code, groupDigits, table } from './markdown.ts';
import type { CorpusResult } from './types.ts';

/** Families listed in the Markdown report. */
export const FAMILIES_SHOWN = 60;
/** Areas listed in the Markdown report. */
export const AREAS_SHOWN = 40;

const w = (n: number) => n.toFixed(4);

function stepTable(steps: readonly Step[]): string[] {
  return table(
    ['Step', 'Family', 'New cards', 'New weight', 'Cards so far', 'Likely class'],
    steps.map((step, index) => [
      String(index + 1),
      cell(code(step.family.id)),
      String(step.newCards),
      w(step.newWeight),
      groupDigits(step.totalCards),
      cell(step.family.likely),
    ]),
  );
}

function row(family: Family, index: number): string[] {
  return [
    String(index + 1),
    cell(code(family.id)),
    String(family.cards),
    String(family.soloCards),
    w(family.weight),
    String(family.shapes),
    cell(family.likely),
    cell(code(family.examples[0] ?? '')),
    cell(family.topCards.slice(0, 3).join(', ')),
  ];
}

export function renderFamilies(corpus: CorpusResult, report: FamilyReport): string {
  const lines: string[] = [
    '# Families',
    '',
    `Generated from \`${corpus.source}\` with parser version ${corpus.parserVersion}: ` +
      `${groupDigits(report.unsupportedCards)} unsupported cards, ` +
      `${groupDigits(report.families.length)} families. ` +
      'A family is one grammar gap (the closest rule and the words the grammar stopped at, ' +
      'with colours, basic land types, numbers and players normalised) or one missing engine ' +
      'feature. The diagnosis is the pipeline\'s own; "likely class" is a first guess, and ' +
      "the playbook's step 3 decides.",
    '',
    'Regenerate with `pnpm corpus:families` (the owner runs it on the bulk file; see ' +
      '`docs/CORPUS.md`). Weight is the sum of 1 / EDHREC rank over the cards.',
    '',
    '## Unlock order, by popularity',
    '',
    'Greedy: each step is the family that, fixed together with the steps above it, makes the most ' +
      'popularity weight of cards fully supported. A card with two families counts only when ' +
      'both are fixed. Cards that another reason blocks (layout, card type, printed values, ' +
      'validation) are never counted. The order follows single popular cards, so it is the ' +
      'right list for what players meet first and the wrong one for the fastest rise in cards.',
    '',
    ...stepTable(report.steps),
    '',
    '## Unlock order, by number of cards',
    '',
    'The same greedy order with the number of cards completed first (popularity breaks ties): ' +
      'the fastest rise of the supported share.',
    '',
    ...stepTable(report.stepsByCards),
    '',
    '## By grammar area',
    '',
    'Families rolled up by the rule the grammar stopped near (or the missing feature). An area ' +
      'is not a work item: "families" are its distinct phrases and "batchable" are those of at ' +
      `least ${BATCH_MIN} cards. A high count of cards with few batchable families is a long tail ` +
      'of one-off wordings.',
    '',
    ...table(
      ['Area', 'Cards', 'Weight', 'Families', 'Batchable'],
      report.rules
        .slice(0, AREAS_SHOWN)
        .map((r) => [
          cell(code(r.key)),
          String(r.cards),
          w(r.weight),
          String(r.families),
          String(r.batchable),
        ]),
    ),
    '',
    `## The heaviest families (top ${Math.min(FAMILIES_SHOWN, report.families.length)})`,
    '',
    '"Solo" cards have no other blocker: fixing the family supports them. "Shapes" is how ' +
      'many differently worded abilities the family holds: a high number means one rule ' +
      'change with a broad pattern, a low one a single phrase.',
    '',
    ...table(
      ['#', 'Family', 'Cards', 'Solo', 'Weight', 'Shapes', 'Likely class', 'Example', 'Cards'],
      report.families.slice(0, FAMILIES_SHOWN).map(row),
    ),
    '',
    '## Cards blocked by something else',
    '',
    `${groupDigits(report.blockedByOther)} unsupported cards have a reason that is not a parse ` +
      'failure; no family completes them.',
    '',
  ];
  if (report.otherReasons.length > 0) {
    lines.push(
      ...table(
        ['Reason', 'Cards'],
        report.otherReasons.slice(0, 30).map((r) => [cell(r.reason), String(r.cards)]),
      ),
      '',
    );
  }
  return lines.join('\n');
}

/** The batches the routines read: every family with its real lines and cards. */
export function renderFamiliesJson(corpus: CorpusResult, report: FamilyReport): string {
  const stepOf = new Map(report.steps.map((step, index) => [step.family.id, index + 1]));
  const stepByCards = new Map(
    report.stepsByCards.map((step, index) => [step.family.id, index + 1]),
  );
  const data = {
    source: corpus.source,
    parserVersion: corpus.parserVersion,
    unsupportedCards: report.unsupportedCards,
    blockedByOther: report.blockedByOther,
    rules: report.rules,
    families: report.families.map((family) => ({
      ...family,
      step: stepOf.get(family.id) ?? null,
      stepByCards: stepByCards.get(family.id) ?? null,
    })),
  };
  return `${JSON.stringify(data, null, 2)}\n`;
}
