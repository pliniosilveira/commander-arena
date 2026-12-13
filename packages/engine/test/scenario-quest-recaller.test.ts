// Arcade Gannon (Science! deck): "Once during each of your turns, you may cast an artifact or Human spell from your graveyard with mana value less than or equal to the number of
// quest counters on ~", as the SYNTHETIC card of `src/cards/fixtures/synthetic-quest-recaller.ts` (the cards package checks that the grammar lowers the real text to the same node).
// Pins: CR 601.2a (casting from the graveyard by permission), CR 202.3 (the mana value of a card in the graveyard), CR 122.1 (counters on the permanent), CR 404.1 (a graveyard is its
// owner's). The rules text was not checked against the Comprehensive Rules file (not in the repository); only numbers the code already cites are used.
import { describe, expect, test } from 'vitest';
import { getLegalActions, syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const RECALLER = 'SYNTHETIC Quest Recaller';
const TRINKET = 'SYNTHETIC Quest Trinket'; // {1} artifact
const GADGET = 'SYNTHETIC Quest Gadget'; // {2} artifact
const SQUIRE = 'SYNTHETIC Quest Squire'; // {1}{W} Human creature
const HOUND = 'SYNTHETIC Quest Hound'; // {1}{W} Dog creature
const BEARS = 'Grizzly Bears';
const PLAINS = 'Plains';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

test('the card is valid', () => {
  expect(validateCard(syntheticCard(RECALLER))).toEqual([]);
});

/** The names of the cards of the graveyard of `seat` that the engine lists a cast of for it. */
function castable(g: ScenarioGame, seat: 0 | 1 | 2 = 0): string[] {
  return getLegalActions(g.state, seat).flatMap((a) => {
    const obj = a.kind === 'castSpell' ? g.state.objects[a.object] : undefined;
    if (obj?.zone !== 'graveyard') return [];
    const card = obj.card == null ? undefined : g.state.cards[obj.card];
    return card === undefined ? [] : [g.state.definitions[card.definition]?.name ?? '?'];
  });
}

describe('Arcade Gannon: once during each of your turns, cast an artifact or Human spell from your graveyard with mana value at most its quest counters', () => {
  const game = (quest: number, yard: readonly string[], active: 0 | 1 | 2 = 0) =>
    scenario({ seats: 3 })
      .seat(0)
      .battlefield(RECALLER, { counters: quest > 0 ? { quest } : {} })
      .battlefield(PLAINS, PLAINS, PLAINS, PLAINS)
      .graveyard(...yard)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active, turn: 4 + active })
      .build();

  test('an artifact and a Human are castable, a non-Human creature is not', () => {
    const g = game(2, [TRINKET, SQUIRE, HOUND]);
    expect(castable(g).sort()).toEqual([SQUIRE, TRINKET].sort());
  });

  test('the mana value must be at most the quest counters, read now', () => {
    expect(castable(game(0, [TRINKET, SQUIRE]))).toEqual([]);
    expect(castable(game(1, [TRINKET, GADGET, SQUIRE]))).toEqual([TRINKET]);
    expect(castable(game(2, [TRINKET, GADGET, SQUIRE])).sort()).toEqual(
      [GADGET, SQUIRE, TRINKET].sort(),
    );
  });

  test('the spell costs its mana cost, resolves onto the battlefield, and the card is not exiled', () => {
    const g = game(2, [SQUIRE]);
    g.act(0).cast(SQUIRE, { pay: true });
    g.passAll();
    g.expect.zone(SQUIRE, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('once each turn: a second card is refused after the first is cast', () => {
    const g = game(2, [TRINKET, GADGET]);
    expect(castable(g).sort()).toEqual([GADGET, TRINKET].sort());
    g.act(0).cast(TRINKET, { pay: true });
    g.passAll();
    expect(castable(g)).toEqual([]);
    g.expect.zone(GADGET, 'graveyard', { seat: 0 });
  });

  test('without the permanent nothing can be cast from the graveyard', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(PLAINS, PLAINS, BEARS)
      .graveyard(TRINKET, SQUIRE)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 4 })
      .build();
    expect(castable(g)).toEqual([]);
  });

  test("only the controller gets it: in a 3-seat game others cannot cast from their graveyards, and not from the controller's", () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(RECALLER, { counters: { quest: 3 } })
      .graveyard(TRINKET)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(PLAINS, PLAINS)
      .graveyard(GADGET)
      .library(...LIBRARY)
      .seat(2)
      .battlefield(PLAINS, PLAINS)
      .graveyard(SQUIRE)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1, turn: 5 })
      .build();
    expect(castable(g, 1)).toEqual([]);
    expect(castable(g, 2)).toEqual([]);
    expect(castable(g, 0)).toEqual([]); // not seat 0's own turn
  });

  test("the cards of another player's graveyard are not castable by the controller", () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(RECALLER, { counters: { quest: 3 } })
      .battlefield(PLAINS, PLAINS, PLAINS)
      .library(...LIBRARY)
      .seat(1)
      .graveyard(GADGET)
      .library(...LIBRARY)
      .seat(2)
      .graveyard(SQUIRE)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 4 })
      .build();
    expect(castable(g, 0)).toEqual([]);
  });

  test("it is the controller's own turn only", () => {
    const g = game(3, [TRINKET], 1);
    expect(castable(g, 0)).toEqual([]);
  });
});
