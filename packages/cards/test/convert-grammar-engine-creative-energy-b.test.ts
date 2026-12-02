// The Creative Energy deck (issue 114), group B: paying a chosen amount of energy. REAL cards of the golden corpus read through the grammar only (no override), defined in an engine
// scenario and played through applyAction on three and four seats: Sphinx of the Revelation ("{W}{U}{U}, {T}, Pay X {E}: Draw X cards.", CR 107.3a, 107.14, 118.3, 602.2b).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const SPHINX = real('Sphinx of the Revelation');
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('the cards read', () => {
  test.each([SPHINX])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test('Sphinx of the Revelation: "Pay X {E}" is the energy cost with countX, and the draw reads X', () => {
    const activated = SPHINX.card.definition.faces[0]?.abilities.find(
      (a) => a.kind === 'activated',
    );
    expect(activated).toEqual({
      kind: 'activated',
      cost: [
        { kind: 'mana', symbols: ['W', 'U', 'U'] },
        { kind: 'tap' },
        { kind: 'energy', count: 1, countX: true },
      ],
      effect: { kind: 'draw', player: { kind: 'you' }, count: { kind: 'x' } },
    });
  });

  test.each([
    // Two counters for each X, a mana ability and an offer that pays X energy are not read.
    'Pay X {E}{E}: Draw X cards.',
    '{T}, Pay X {E}: Add X mana of any one color.',
    'At the beginning of your upkeep, you may pay X {E}. If you do, draw X cards.',
  ])('still refused: %s', (text) => {
    const card = parseOnly(
      syntheticCard({ name: 'SYNTHETIC Near Miss', typeLine: 'Artifact', oracleText: text }),
    );
    expect(card.support.status).toBe('unsupported');
  });
});

describe('Sphinx of the Revelation (CR 107.3a, 107.14, 118.3, 602.2b)', () => {
  const table = (energy: number, seats: 3 | 4) => {
    let b = scenario({ seats })
      .define(SPHINX.card.definition)
      .seat(0)
      .library(...FILLER)
      .energy(energy)
      .battlefield(SPHINX.golden.name, 'Plains', 'Island', 'Island');
    for (let s = 1; s < seats; s++) b = b.seat(s).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('four seats: X is offered up to the energy, X = 3 pays three energy and draws three cards', () => {
    const g = table(4, 4);
    g.act(0).activate(SPHINX.golden.name, { pay: true });
    expect(g.state.pending).toMatchObject({ kind: 'chooseX', min: 0, max: 4 });
    g.act(0).chooseX(3);
    g.act(0).payAuto();
    g.passAll();
    g.expect.energy(0, 1);
    g.expect.handSize(0, 3);
  });

  test('three seats: an X above the energy is refused (CR 118.3), and X = 0 pays none and draws nothing', () => {
    const g = table(1, 3);
    expect(() => g.act(0).activate(SPHINX.golden.name, { x: 2, pay: true })).toThrow();
    const h = table(1, 3);
    h.act(0).activate(SPHINX.golden.name, { x: 0, pay: true });
    h.passAll();
    h.expect.energy(0, 1);
    h.expect.handSize(0, 0);
  });

  test('lifelink damage to an opponent gains that much life, and so that many energy', () => {
    const g = table(0, 4);
    g.advanceTo('declareAttackers');
    g.act(0).attack(SPHINX.golden.name, { player: 2 });
    g.advanceTo('postcombatMain');
    g.expect.life(2, 36);
    g.expect.energy(0, 4);
  });
});
