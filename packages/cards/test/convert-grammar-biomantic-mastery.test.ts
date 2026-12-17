// "Draw a card for each creature target player controls, then draw a card for each creature another target player controls." (Biomantic Mastery): the count `amount.for-each` of
// the permanents "another target player" controls, a second player target that must differ from the first (the engine's `differentFrom`; CR 115.1, 115.3, checked with `pnpm rule`).
// Ruling: both targets are chosen before any card is drawn, they must be different, and one may be the caster. The counts are read as each instruction runs (CR 608.2c); a target that
// became illegal gives no information, and the other part still happens (CR 608.2b). The real card comes from the golden corpus, read through the grammar only; the creatures are SYNTHETIC.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = cards.find((c) => c.name === 'Biomantic Mastery');
if (golden === undefined) throw new Error('Biomantic Mastery is not in the golden corpus');
const MASTERY = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
const NAME = MASTERY.definition.name;
const creaturesOf = (id: string) => ({
  kind: 'draw',
  player: { kind: 'you' },
  count: {
    kind: 'countOf',
    filter: { types: ['creature'], controlledBy: { kind: 'target', id } },
  },
});

describe('the card reads', () => {
  test('supported: two player targets, the second different from the first, and two draws', () => {
    expect(MASTERY.support.unparsed).toEqual([]);
    expect(MASTERY.support.status).toBe('supported');
    expect(validateCard(MASTERY.definition)).toEqual([]);
    expect(MASTERY.definition.faces[0]?.spell).toEqual({
      targets: [
        { id: 't1', what: { kind: 'player', filter: 'any' } },
        { id: 't2', what: { kind: 'player', filter: 'any' }, differentFrom: 't1' },
      ],
      effect: { kind: 'sequence', effects: [creaturesOf('t1'), creaturesOf('t2')] },
    });
  });

  test('"another target player" with no player target before it names nothing to differ from: unread', () => {
    dropped('Draw a card for each creature another target player controls.', 'sorcery');
  });
});

const BEAR = parsed('SYNTHETIC Mastery Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});
const LANDS = ['Forest', 'Forest', 'Forest', 'Forest', 'Island', 'Island', 'Island'] as const;
const LIBRARY = Array.from({ length: 10 }, () => 'Island');

function table(bears: readonly [number, number, number]) {
  const b = scenario({ seats: 3 }).define(MASTERY.definition).define(BEAR);
  for (const seat of [0, 1, 2] as const) {
    const s = b.seat(seat).library(...LIBRARY);
    const count = bears[seat];
    if (count > 0) s.battlefield(...Array.from({ length: count }, () => BEAR.name));
  }
  b.seat(0)
    .hand(NAME)
    .battlefield(...LANDS);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Biomantic Mastery in a game of three seats (CR 115.1, 608.2b, 608.2c)', () => {
  test('two opponents: one card for each creature of each', () => {
    const g = table([0, 2, 3]);
    g.act(0).cast(NAME, { targets: [{ player: 1 }, { player: 2 }], pay: true });
    g.passAll();
    g.expect.handSize(0, 5);
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('one of the targets may be the caster (the ruling)', () => {
    const g = table([1, 2, 3]);
    g.act(0).cast(NAME, { targets: [{ player: 0 }, { player: 2 }], pay: true });
    g.passAll();
    g.expect.handSize(0, 4);
  });

  test('the same player cannot be both targets (CR 115.3)', () => {
    const g = table([0, 2, 3]);
    expect(() =>
      g.act(0).cast(NAME, { targets: [{ player: 1 }, { player: 1 }], pay: true }),
    ).toThrow();
  });

  test('a target that left the game gives nothing; the other part still happens (CR 608.2b)', () => {
    const g = table([0, 2, 3]);
    g.act(0).cast(NAME, { targets: [{ player: 1 }, { player: 2 }], pay: true });
    g.act(0).pass();
    g.act(1).concede();
    g.passAll();
    g.expect.handSize(0, 3);
  });
});
