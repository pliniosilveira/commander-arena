// Master's Councillors (deck support, Bard): the wording of the REAL card, read through the grammar only (never a fixture), defined in an engine scenario and played through applyAction.
// The names start with "SYNTHETIC"; the Oracle text is that of the golden corpus.
//
// "Vigilance / This creature gets +2/+0 for each graveyard with seven or more cards in it. / Whenever you draw your second card each turn, target player mills three cards."
// (CR 404.1, 613.4c, 611.3a, 121.1, 603.2, 701.17; ruling 2026-06-29: the triggered ability can trigger only once each turn, it does not matter whether the creature was on the battlefield
// when the first card was drawn, and it does not trigger at all if it is not there when the second card is drawn.)
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const COUNCILLORS = parsed(
  "SYNTHETIC Parsed Master's Councillors",
  'Creature — Human Advisor',
  'Vigilance\nThis creature gets +2/+0 for each graveyard with seven or more cards in it.\nWhenever you draw your second card each turn, target player mills three cards.',
  { manaCost: '{2}{U}', colors: ['U'], power: '2', toughness: '4' },
);
const SEER = parsed('SYNTHETIC Parsed Draw One', 'Instant', 'Draw a card.', {
  manaCost: '{U}',
  colors: ['U'],
});
const SEER_AGAIN = parsed('SYNTHETIC Parsed Draw One Again', 'Instant', 'Draw a card.', {
  manaCost: '{U}',
  colors: ['U'],
});
const MILL = parsed('SYNTHETIC Parsed Mill One', 'Instant', 'Target player mills a card.', {
  manaCost: '{U}',
  colors: ['U'],
});
const TOME = parsed('SYNTHETIC Parsed Draw Three', 'Instant', 'Draw three cards.', {
  manaCost: '{U}',
  colors: ['U'],
});

const FILLER = Array.from({ length: 20 }, () => 'Island');
const SEVEN = Array.from({ length: 7 }, () => 'Swamp');
const SIX = Array.from({ length: 6 }, () => 'Swamp');

describe('the card is valid and reads as the Oracle text says', () => {
  test('valid, with the graveyard count as a plus two power and the second-draw trigger', () => {
    expect(validateCard(COUNCILLORS)).toEqual([]);
    const abilities = COUNCILLORS.faces[0]?.abilities ?? [];
    expect(abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: { kind: 'this' },
        power: { kind: 'graveyardsWithAtLeast', atLeast: 7, factor: 2 },
        toughness: 0,
      },
    });
    expect(abilities).toContainEqual(
      expect.objectContaining({
        kind: 'triggered',
        trigger: { kind: 'drawn', who: 'you', nth: 2 },
      }),
    );
  });
});

describe("Master's Councillors: the power", () => {
  const board = (mine: readonly string[], theirs: readonly string[], third: readonly string[]) =>
    scenario({ seats: 3 })
      .define(COUNCILLORS)
      .seat(0)
      .library(...FILLER)
      .graveyard(...mine)
      .battlefield(COUNCILLORS.name)
      .seat(1)
      .library(...FILLER)
      .graveyard(...theirs)
      .seat(2)
      .library(...FILLER)
      .graveyard(...third)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('no graveyard with seven cards: the printed power', () => {
    const g = board(SIX, SIX, SIX);
    g.expect.pt(COUNCILLORS.name, 2, 4);
  });

  test('your own graveyard counts, and so does an opponent’s', () => {
    board(SEVEN, [], []).expect.pt(COUNCILLORS.name, 4, 4);
    board([], SEVEN, []).expect.pt(COUNCILLORS.name, 4, 4);
    board([], [], SEVEN).expect.pt(COUNCILLORS.name, 4, 4);
  });

  test('each graveyard with seven or more counts: two of them are +4, three +6, and eight cards is still one', () => {
    board(SEVEN, SEVEN, []).expect.pt(COUNCILLORS.name, 6, 4);
    board(SEVEN, SEVEN, [...SEVEN, 'Swamp']).expect.pt(COUNCILLORS.name, 8, 4);
    board([...SEVEN, 'Swamp'], [], []).expect.pt(COUNCILLORS.name, 4, 4);
  });

  test('it follows the graveyards: a mill that takes one to seven cards raises the power at once', () => {
    const g = scenario({ seats: 3 })
      .define(COUNCILLORS)
      .define(MILL)
      .seat(0)
      .library(...FILLER)
      .hand(MILL.name)
      .battlefield('Island', COUNCILLORS.name)
      .seat(1)
      .library(...FILLER)
      .graveyard(...SIX)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.expect.pt(COUNCILLORS.name, 2, 4);
    g.act(0).cast(MILL.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.pt(COUNCILLORS.name, 4, 4);
  });
});

describe("Master's Councillors: the second card each turn", () => {
  const board = (extra: { battlefield?: boolean } = {}) => {
    const b = scenario({ seats: 3 })
      .define(COUNCILLORS)
      .define(SEER)
      .define(SEER_AGAIN)
      .define(TOME)
      .seat(0)
      .library(...FILLER)
      .hand(SEER.name, SEER_AGAIN.name, TOME.name, COUNCILLORS.name)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island');
    if (extra.battlefield !== false) b.battlefield(COUNCILLORS.name);
    return b
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  };

  test('the first draw does nothing, the second makes the chosen player mill three', () => {
    const g = board();
    g.act(0).cast(SEER.name, { pay: true });
    g.passAll();
    g.expect.librarySize(2, 20);
    g.act(0).cast(SEER_AGAIN.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.librarySize(2, 17);
    g.expect.librarySize(1, 20);
    g.expect.invariants();
  });

  test('it triggers once: three cards drawn at once are the second and third, and it triggers for the second only', () => {
    const g = board();
    g.act(0).cast(TOME.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.librarySize(1, 17);
    // A fourth card drawn later in the turn is no trigger.
    g.act(0).cast(SEER.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.librarySize(1, 17);
    g.expect.librarySize(2, 20);
  });

  test('it counts a card drawn before the creature was there (ruling 2026-06-29)', () => {
    const g = board({ battlefield: false });
    g.act(0).cast(SEER.name, { pay: true });
    g.passAll();
    g.act(0).cast(COUNCILLORS.name, { pay: true });
    g.passAll();
    g.act(0).cast(SEER_AGAIN.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.librarySize(1, 17);
  });

  test('without the creature on the battlefield as the second card is drawn, there is no trigger', () => {
    const g = board({ battlefield: false });
    g.act(0).cast(SEER.name, { pay: true });
    g.passAll();
    g.act(0).cast(SEER_AGAIN.name, { pay: true });
    g.passAll();
    g.expect.librarySize(1, 20);
    g.expect.librarySize(2, 20);
  });
});
