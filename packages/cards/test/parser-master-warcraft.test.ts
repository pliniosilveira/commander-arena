// Master Warcraft (issue 193): the lowering of the real text (the cast timing, "You choose which creatures attack this turn." and the existing "You choose which creatures block this
// turn and how those creatures block."), the near misses the grammar must not read, and the real card imported with no override. The engine runs what is lowered in
// scenario-master-warcraft-real.test.ts and packages/engine/test/scenario-master-warcraft.test.ts. CR 508.1, 508.1a, 509.1, 509.1a, 601.3, 101.2.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { read, readAll } from './parser-p5-helpers';

const TEXT = [
  'Cast ~ only before attackers are declared.',
  'You choose which creatures attack this turn.',
  'You choose which creatures block this turn and how those creatures block.',
].join('\n');

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

describe('Master Warcraft: the real text', () => {
  test('the cast restriction, then the two choices as a sequence', () => {
    const { abilities, spell, unparsed } = readAll(TEXT, 'instant');
    expect(unparsed).toEqual([]);
    expect(abilities).toEqual([
      {
        kind: 'static',
        static: { kind: 'cantCastThis' },
        condition: { kind: 'not', term: { kind: 'beforeAttackers' } },
      },
    ]);
    expect(spell?.effect).toEqual({
      kind: 'sequence',
      effects: [{ kind: 'controlAttacks' }, { kind: 'controlBlocks' }],
    });
  });

  test('the real card imports as supported with nothing unparsed and no override', () => {
    const card = GOLDEN.find((c) => c.name === 'Master Warcraft');
    if (card === undefined) throw new Error('Master Warcraft is not in the golden corpus');
    const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.reasons).toEqual([]);
    expect(imported.support.status).toBe('supported');
    const [face] = imported.definition.faces;
    expect(face?.abilities).toEqual([
      {
        kind: 'static',
        static: { kind: 'cantCastThis' },
        condition: { kind: 'not', term: { kind: 'beforeAttackers' } },
      },
    ]);
    expect(face?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [{ kind: 'controlAttacks' }, { kind: 'controlBlocks' }],
    });
  });
});

describe('the attack choice on its own', () => {
  test('"You choose which creatures attack this turn." is controlAttacks', () => {
    const { spell, unparsed } = readAll('You choose which creatures attack this turn.', 'instant');
    expect(unparsed).toEqual([]);
    expect(spell?.effect).toEqual({ kind: 'controlAttacks' });
  });
});

describe('near misses are not read', () => {
  test('another duration, another chooser, a second instruction or a different choice', () => {
    for (const text of [
      'You choose which creatures attack this combat.',
      'You choose which creatures attack this turn and how those creatures attack.',
      'You choose which creatures attack.',
      'Target opponent chooses which creatures attack this turn.',
      'You choose which creatures attack this turn and draw a card.',
      'You choose which creatures attack this turn',
    ]) {
      const parsed = read(text, 'instant');
      expect(parsed.spell, text).toBeNull();
      expect(parsed.unparsed.length, text).toBeGreaterThan(0);
    }
  });

  test('another cast restriction is not read', () => {
    for (const text of [
      'Cast ~ only before attackers are declared',
      'Cast ~ only before blockers are declared.',
      'Cast ~ only before attackers are declared on your turn.',
      "Cast ~ only before attackers are declared on an opponent's turn.",
      'Cast ~ only before attackers are declared and only once each turn.',
    ]) {
      const parsed = read(text, 'instant');
      expect(parsed.unparsed.length, text).toBeGreaterThan(0);
    }
  });
});
