// The Eldrazi Incursion deck (issue 115), group D: opponent library and exile effects, and copies. REAL cards of the golden corpus read through the grammar only (no override), defined
// in an engine scenario and played through applyAction on three and four seats: Sire of Stagnation ("Whenever a land an opponent controls enters, that player exiles the top two cards of
// their library and you draw two cards", CR 603.2, 701.13, 401.1, 121.1).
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

const SIRE = real('Sire of Stagnation');
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('the cards read', () => {
  test.each([SIRE])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test("Sire of Stagnation: the land's controller exiles from their own library, the controller of the Sire draws", () => {
    const triggered = SIRE.card.definition.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(triggered).toEqual({
      kind: 'triggered',
      trigger: {
        kind: 'entersBattlefield',
        what: { types: ['land'], controller: 'opponent' },
      },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'exileTop',
            count: 2,
            from: { kind: 'controllerOf', of: { kind: 'triggerSubject' } },
          },
          { kind: 'draw', player: { kind: 'you' }, count: 2 },
        ],
      },
    });
  });
});

describe('Sire of Stagnation (CR 603.2, 701.13, 401.1, 121.1)', () => {
  const NAME = SIRE.golden.name;
  const table = (
    seats: 3 | 4,
    active: 0 | 1 | 2 | 3,
    libraries?: Partial<Record<number, string[]>>,
  ) => {
    const b = scenario({ seats }).define(SIRE.card.definition);
    for (let s = 0; s < seats; s += 1) {
      b.seat(s as 0 | 1 | 2 | 3).library(...(libraries?.[s] ?? FILLER));
      if (s === 0) b.battlefield(NAME);
      else b.hand('Island');
    }
    return b.at('precombatMain', { active, turn: 3 }).build();
  };

  test.each([3, 4] as const)(
    '%i seats: the opponent who plays the land exiles the top two cards of their library, nobody else does, and the Sire’s controller draws two',
    (seats) => {
      const g = table(seats, 2);
      g.act(2).playLand('Island');
      g.expect.stack([`${NAME} (ability)`]);
      g.passAll();
      g.expect.zone('Plains', 'exile', { seat: 2, count: 2 });
      g.expect.librarySize(2, 2);
      g.expect.librarySize(1, 4);
      if (seats === 4) g.expect.librarySize(3, 4);
      g.expect.librarySize(0, 2);
      g.expect.handSize(0, 2);
    },
  );

  test('its controller’s own land does not trigger it', () => {
    const g = scenario({ seats: 3 })
      .define(SIRE.card.definition)
      .seat(0)
      .library(...FILLER)
      .battlefield(NAME)
      .hand('Island')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).playLand('Island');
    g.expect.stack([]);
    g.expect.handSize(0, 0);
  });

  test('the ruling: with one card in that library, that card is exiled, and the Sire’s controller still draws two', () => {
    const g = table(4, 3, { 3: ['Plains'] });
    g.act(3).playLand('Island');
    g.passAll();
    g.expect.zone('Plains', 'exile', { seat: 3, count: 1 });
    g.expect.librarySize(3, 0);
    g.expect.hasLost(3, false);
    g.expect.handSize(0, 2);
  });
});
