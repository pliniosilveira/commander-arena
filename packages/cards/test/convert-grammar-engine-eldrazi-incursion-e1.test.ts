// The Eldrazi Incursion deck (issue 115), group E1: statics, choices and keyword grants. REAL cards of the golden corpus read through the grammar only (no override),
// defined in an engine scenario and played through applyAction on three and four seats: Eldritch Immunity ("Target creature you control gains protection from each color until
// end of turn", with overload, CR 702.16a, 105.1, 702.96a).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const IMMUNITY = real('Eldritch Immunity');
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';

describe('the cards read', () => {
  test.each([IMMUNITY])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test('Eldritch Immunity: protection from the five colors for one target creature you control, and overload', () => {
    const face = IMMUNITY.card.definition.faces[0];
    expect(face?.spell?.effect).toEqual({
      kind: 'grantKeyword',
      objects: { kind: 'target', id: 't1' },
      keyword: { kind: 'protection', from: 'color', colors: ['W', 'U', 'B', 'R', 'G'] },
      duration: 'untilEndOfTurn',
    });
    expect(face?.alternativeCosts).toEqual([
      { kind: 'overload', cost: [{ kind: 'mana', symbols: ['4', 'C'] }] },
    ]);
  });
});

describe('Eldritch Immunity (CR 702.16a, 105.1, 702.96a)', () => {
  const NAME = IMMUNITY.golden.name;
  const table = () =>
    scenario({ seats: 4 })
      .define(IMMUNITY.card.definition)
      .seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield(BEARS, 'Serra Angel', 'Sol Ring', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .library(...FILLER)
      .hand(BOLT)
      .battlefield('Mountain', BEARS)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the target gains protection from each color: a red spell of an opponent can no longer target it', () => {
    const g = table();
    g.act(0).cast(NAME, { targets: [{ name: BEARS, seat: 0 }], pay: true });
    g.passAll();
    g.expect.derived({ name: BEARS, seat: 0 }, { keywords: ['protection'] });
    g.expect.derived('Serra Angel', { keywords: ['flying', 'vigilance'] });
    g.act(0).pass();
    g.act(1).cast(BOLT);
    const pending = g.state.pending;
    if (pending?.kind !== 'targets') throw new Error('the Bolt asks for its target');
    const legal = JSON.stringify(pending.specs[0]?.legal);
    const id = (name: string, seat: 0 | 1) => g.find({ name, seat, zone: 'battlefield' })[0]?.id;
    expect(legal).not.toContain(`"${id(BEARS, 0)}"`);
    // The Angel and the opponent's own Bears were not the target: they can still be aimed at.
    expect(legal).toContain(`"${id('Serra Angel', 0)}"`);
    expect(legal).toContain(`"${id(BEARS, 1)}"`);
  });

  test('overloaded: each creature you control gains it, and no creature of an opponent', () => {
    const g = table();
    g.act(0).cast(NAME, { alternative: 'overload', pay: true });
    g.passAll();
    g.expect.derived({ name: BEARS, seat: 0 }, { keywords: ['protection'] });
    g.expect.derived('Serra Angel', { keywords: ['flying', 'vigilance', 'protection'] });
    g.expect.derived({ name: BEARS, seat: 1 }, { keywords: [] });
  });
});
