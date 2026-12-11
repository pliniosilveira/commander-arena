// Deep Space Scan (deck support, Bard): the wording of the REAL card, read through the grammar only (never a fixture), defined in an engine scenario and played through applyAction.
// The name starts with "SYNTHETIC"; the Oracle text is that of the golden corpus.
//
// "Strange new worlds — Draw X cards, where X is the number of differently named lands you control. You have no maximum hand size until your next turn."
// (CR 201.2, 121.1, 107.3c, 608.2c, 402.2, 611.2a; ruling 2026-10-07: each land is counted once unless its name is exactly that of one already counted, and X is worked out once, as the
// spell resolves.)
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const SCAN = parsed(
  'SYNTHETIC Parsed Deep Space Scan',
  'Sorcery',
  'Strange new worlds — Draw X cards, where X is the number of differently named lands you control. You have no maximum hand size until your next turn.',
  { manaCost: '{3}{U}', colors: ['U'] },
);

const FILLER = Array.from({ length: 20 }, () => 'Island');

describe('the card is valid and reads as the Oracle text says', () => {
  test('valid, with the count of names of lands you control and the hand size effect', () => {
    expect(validateCard(SCAN)).toEqual([]);
    const effect = SCAN.faces[0]?.spell?.effect;
    expect(effect).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'draw',
          player: { kind: 'you' },
          count: {
            kind: 'differentNamesAmong',
            filter: { types: ['land'], controller: 'you' },
          },
        },
        { kind: 'noMaxHandSizeUntilYourNextTurn' },
      ],
    });
  });
});

describe('Deep Space Scan', () => {
  const board = (lands: readonly string[], oppLands: readonly string[] = []) => {
    const b = scenario({ seats: 3 })
      .define(SCAN)
      .seat(0)
      .library(...FILLER)
      .hand(SCAN.name)
      .battlefield('Island', 'Island', 'Island', 'Island', ...lands)
      .seat(1)
      .library(...FILLER)
      .battlefield(...oppLands)
      .seat(2)
      .library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 1 }).build();
  };

  test('four Islands are one name: one card, and the spell itself leaves the hand', () => {
    const g = board([]);
    g.act(0).cast(SCAN.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.zone(SCAN.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('lands of different names each count once however many there are', () => {
    const g = board(['Plains', 'Plains', 'Swamp', 'Forest']);
    g.act(0).cast(SCAN.name, { pay: true });
    g.passAll();
    // Island, Plains, Swamp, Forest: four names.
    g.expect.handSize(0, 4);
    g.expect.invariants();
  });

  test('only lands you control are counted: an opponent’s differently named lands add nothing', () => {
    const g = board(['Swamp'], ['Plains', 'Mountain', 'Forest']);
    g.act(0).cast(SCAN.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 2);
  });

  test('you have no maximum hand size through the end of the turn (the cleanup step discards nothing)', () => {
    const g = scenario({ seats: 2 })
      .define(SCAN)
      .seat(0)
      .library(...FILLER)
      .hand(SCAN.name, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .battlefield('Island', 'Island', 'Island', 'Island', 'Plains', 'Swamp', 'Forest')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(SCAN.name, { pay: true });
    g.passAll();
    // Four names drawn on top of seven cards in hand: eleven cards at the cleanup step.
    g.expect.handSize(0, 11);
    g.advanceTo('end', { attack: false });
    g.passAll();
    g.expect.noEvent({ kind: 'discarded' });
    g.expect.handSize(0, 11);
  });
});
