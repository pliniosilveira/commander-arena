// Cruel Calculations (deck support, Bard): the wording of the REAL card, read through the grammar only (never a fixture), defined in an engine scenario and played through applyAction.
// The names start with "SYNTHETIC"; the Oracle text is that of the golden corpus.
//
// "Draw X cards, where X is the number of cards that were put into target player's graveyard from their library this turn."
// (CR 404.1, 400.3, 701.17, 121.1, 107.3c, 608.2c.) The helper cards are SYNTHETIC mill and discard spells with real wording.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const CALC = parsed(
  'SYNTHETIC Parsed Cruel Calculations',
  'Sorcery',
  "Draw X cards, where X is the number of cards that were put into target player's graveyard from their library this turn.",
  { manaCost: '{1}{U}', colors: ['U'] },
);
const MILL = parsed('SYNTHETIC Parsed Mill Three', 'Instant', 'Target player mills three cards.', {
  manaCost: '{U}',
  colors: ['U'],
});
const MILL_AGAIN = parsed(
  'SYNTHETIC Parsed Mill Three Again',
  'Instant',
  'Target player mills three cards.',
  { manaCost: '{U}', colors: ['U'] },
);
const DISCARD = parsed(
  'SYNTHETIC Parsed Discard Two',
  'Sorcery',
  'Target player discards two cards.',
  { manaCost: '{B}', colors: ['B'] },
);

const FILLER = Array.from({ length: 20 }, () => 'Island');

describe('the card is valid and reads as the Oracle text says', () => {
  test('valid: the controller draws, and the count reads the graveyard of the target player', () => {
    expect(validateCard(CALC)).toEqual([]);
    expect(CALC.faces[0]?.spell).toEqual({
      targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
      effect: {
        kind: 'draw',
        player: { kind: 'you' },
        count: {
          kind: 'cardsToGraveyardThisTurn',
          from: ['library'],
          player: { kind: 'target', id: 't1' },
        },
      },
    });
  });
});

describe('Cruel Calculations', () => {
  const board = (seats: 2 | 3 = 3) => {
    const b = scenario({ seats })
      .define(CALC)
      .define(MILL)
      .define(MILL_AGAIN)
      .define(DISCARD)
      .seat(0)
      .library(...FILLER)
      .hand(CALC.name, MILL.name, MILL_AGAIN.name, DISCARD.name)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Swamp')
      .seat(1)
      .library(...FILLER)
      .hand('Island', 'Swamp', 'Forest')
      .battlefield('Island');
    if (seats === 3)
      b.seat(2)
        .library(...FILLER)
        .battlefield('Island');
    return b.at('precombatMain', { active: 0, turn: 1 }).build();
  };

  test('draws one card for each card milled into the target player’s graveyard this turn', () => {
    const g = board();
    g.act(0).cast(MILL.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).cast(CALC.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    // Three cards milled from the opponent's library: three cards drawn by the caster.
    g.expect.handSize(0, 3 + 2);
    g.expect.invariants();
  });

  test('cards milled into another player’s graveyard are not counted', () => {
    const g = board();
    g.act(0).cast(MILL.name, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.act(0).cast(CALC.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    // Nothing went from player 1's library: no card is drawn; the hand is the two spells left.
    g.expect.handSize(0, 2);
  });

  test('the target may be the controller: the cards of their own library count', () => {
    const g = board();
    g.act(0).cast(MILL.name, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.act(0).cast(CALC.name, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.handSize(0, 3 + 2);
  });

  test('two mills add up, and a discard is not a card put there from the library', () => {
    const g = board();
    g.act(0).cast(MILL.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).cast(MILL_AGAIN.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).cast(DISCARD.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(1).chooseCards('Swamp', 'Forest');
    g.act(0).cast(CALC.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    // Six milled, two discarded (not counted): six cards drawn; the hand held only the Calculations and the spent spells.
    g.expect.handSize(0, 6);
    g.expect.invariants();
  });

  test('with nothing milled the spell draws nothing', () => {
    const g = board(2);
    g.act(0).cast(CALC.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.handSize(0, 3);
  });
});
