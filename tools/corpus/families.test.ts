// The families of `pnpm corpus:families`, on plain SYNTHETIC objects, and the command end to end
// on the SYNTHETIC corpus. No real card data.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { type Blocker, buildFamilies, type FamilyCard, keysOf, skeleton } from './families.ts';
import { tempDir, writeForms } from './fixture-files.ts';
import { type Io, run } from './main.ts';
import { syntheticCards } from './synthetic.ts';

const grammar = (text: string, stoppedAt: string, closestRule = 'effect.x'): Blocker => ({
  text,
  closestRule,
  reason: 'unrecognised',
  needs: [],
  stoppedAt,
  reference: '',
});
const missing = (text: string, ...needs: string[]): Blocker => ({
  text,
  closestRule: 'effect.y',
  reason: 'notRunnable',
  needs,
  stoppedAt: '',
  reference: '',
});
const cardOf = (
  name: string,
  rank: number | null,
  blockers: Blocker[],
  otherReasons: string[] = [],
): FamilyCard => ({ name, rank, blockers, otherReasons });

describe('skeleton and keys', () => {
  test('colours, basic land types, numbers and players are variable parts', () => {
    expect(skeleton('Each land is a Swamp in addition')).toBe(
      skeleton('Each land is a Forest in addition'),
    );
    expect(skeleton('Draw two cards. Target player')).toBe(
      skeleton('Draw three cards. Each player'),
    );
    expect(skeleton('a red creature')).toBe(skeleton('a blue creature'));
  });

  test('one family per missing feature, one for a grammar stop, none shared across kinds', () => {
    const feature = keysOf(missing('t', 'effect:b', 'effect:a', 'effect:a'));
    expect(feature.map((k) => k.id)).toEqual([
      'engine-feature: effect:a',
      'engine-feature: effect:b',
    ]);
    const stop = keysOf(grammar('t', 'Each land is a Swamp in addition to', 'effect.land'));
    expect(stop).toHaveLength(1);
    expect(stop[0]?.id).toBe('grammar: effect.land | each land is a {basic}');
    expect(keysOf(grammar('t', 'zork', 'none'))[0]?.kind).toBe('no-rule');
  });
});

describe('buildFamilies', () => {
  const cards = [
    cardOf('Alpha', 1, [grammar('Each land is a Swamp.', 'Each land is a Swamp', 'effect.land')]),
    cardOf('Beta', 2, [grammar('Each land is a Forest.', 'Each land is a Forest', 'effect.land')]),
    cardOf('Gamma', 10, [missing('x', 'effect:a')]),
    cardOf('Delta', 20, [missing('x', 'effect:a'), grammar('zork', 'zork', 'none')]),
    cardOf('Epsilon', 30, [missing('x', 'effect:a')], ['layout']),
  ];
  const report = buildFamilies(cards);
  const byId = (id: string) => report.families.find((f) => f.id === id);

  test('differently worded shapes of one phrase are one family', () => {
    const land = byId('grammar: effect.land | each land is a {basic}');
    expect(land).toMatchObject({ cards: 2, soloCards: 2, shapes: 1 });
    expect(land?.examples).toEqual(['Each land is a Swamp.', 'Each land is a Forest.']);
    expect(land?.topCards).toEqual(['Alpha', 'Beta']);
  });

  test('solo cards leave out cards with another blocker or another reason', () => {
    expect(byId('engine-feature: effect:a')).toMatchObject({ cards: 3, soloCards: 1 });
  });

  test('the unlock order counts a card only when all its families are fixed', () => {
    const ids = report.steps.map((s) => s.family.id);
    expect(ids[0]).toBe('grammar: effect.land | each land is a {basic}');
    expect(report.steps[0]).toMatchObject({ newCards: 2, totalCards: 2 });
    // Gamma needs only effect:a; Delta needs it and a family of its own; Epsilon never counts.
    expect(report.steps[1]).toMatchObject({ newCards: 1, totalCards: 3 });
    expect(report.steps.at(-1)?.totalCards).toBe(4);
    expect(report.blockedByOther).toBe(1);
    expect(report.otherReasons).toEqual([{ reason: 'layout', cards: 1 }]);
  });

  test('the by-cards order puts the family with the most cards first, whatever their popularity', () => {
    const many = [
      cardOf('Popular', 1, [grammar('a', 'solo phrase one', 'effect.a')]),
      ...['X', 'Y', 'Z'].map((n, i) =>
        cardOf(n, 100 + i, [grammar('b', 'shared phrase here', 'effect.b')]),
      ),
    ];
    const r = buildFamilies(many);
    expect(r.steps[0]?.family.closestRule).toBe('effect.a');
    expect(r.stepsByCards[0]).toMatchObject({ newCards: 3 });
    expect(r.stepsByCards[0]?.family.closestRule).toBe('effect.b');
  });

  test('rules roll families up and count the batchable ones', () => {
    const land = report.rules.find((r) => r.key === 'grammar: effect.land');
    expect(land).toMatchObject({ families: 1, batchable: 0, cards: 2 });
    const feature = report.rules.find((r) => r.key === 'engine-feature: effect:a');
    expect(feature).toMatchObject({ cards: 3, batchable: 1 });
  });

  test('is deterministic whatever the order of the cards', () => {
    expect(buildFamilies([...cards].reverse())).toEqual(report);
  });
});

describe('pnpm corpus:families', () => {
  test('writes families.md and families.json from the SYNTHETIC corpus', async () => {
    const forms = await writeForms(syntheticCards());
    const out = await tempDir();
    const lines: string[] = [];
    const io: Io = { out: (t) => lines.push(t), err: (t) => lines.push(t) };
    const code = await run(['families', '--file', forms.gz, '--out', out], io, { repoRoot: out });
    expect(code, lines.join('\n')).toBe(0);
    const json = JSON.parse(await readFile(path.join(out, 'families.json'), 'utf8'));
    expect(json.unsupportedCards).toBeGreaterThan(0);
    expect(json.families.length).toBeGreaterThan(0);
    expect(json.families[0].examples.length).toBeGreaterThan(0);
    const md = await readFile(path.join(out, 'families.md'), 'utf8');
    expect(md).toContain('## Unlock order, by popularity');
    expect(md).toContain('## By grammar area');
    // Rerunning gives the same bytes.
    await run(['families', '--file', forms.gz, '--out', out], io, { repoRoot: out });
    expect(await readFile(path.join(out, 'families.md'), 'utf8')).toBe(md);
  });

  test('refuses --check and a missing input', async () => {
    const lines: string[] = [];
    const io: Io = { out: (t) => lines.push(t), err: (t) => lines.push(t) };
    expect(await run(['families'], io, { repoRoot: '/nonexistent' })).toBe(2);
    expect(
      await run(['families', '--file', 'x', '--check'], io, { repoRoot: '/nonexistent' }),
    ).toBe(2);
  });
});
