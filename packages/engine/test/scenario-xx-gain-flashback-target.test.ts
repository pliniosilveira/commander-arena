// "Target instant or sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost." (`gainFlashbackToTarget`, Judith deck, issue 948).
// Pins: CR 702.34a (Flashback: cast from the graveyard for the flashback cost, exiled when it leaves the stack), CR 118.9 (the cost is an alternative cost, here the mana cost),
// CR 611.2a and 611.2c (an effect that resolves lasts until end of turn and affects the objects it found as it resolved), CR 400.7 (a card that left the graveyard is a new object).
// The grant card is SYNTHETIC, written here; Lightning Bolt and Divination are real cards.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { CardDefinition } from '../src/index';
import { getLegalActions, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const GRANT = 'SYNTHETIC Echo Spark';
const BOLT = 'Lightning Bolt';
const DIVINATION = 'Divination';
const BEARS = 'Grizzly Bears';

const GRANT_CARD: CardDefinition = singleFace({
  name: GRANT,
  manaCost: ['R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText:
    'Target instant or sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost.',
  spell: {
    targets: [
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: {
            zone: 'graveyard',
            controller: 'you',
            anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
          },
        },
      },
    ],
    effect: {
      kind: 'gainFlashbackToTarget',
      objects: { kind: 'target', id: 't1' },
      duration: 'untilEndOfTurn',
    },
  },
});

const table = (seats: 3 | 4, graveyard: readonly string[]) => {
  let b = scenario({ seats })
    .define(GRANT_CARD)
    .seat(0)
    .hand(GRANT)
    .battlefield('Mountain', 'Mountain', 'Mountain', 'Island', 'Island', 'Island');
  for (const card of graveyard) b = b.graveyard(card);
  b = b.seat(1).graveyard(DIVINATION).seat(2);
  if (seats === 4) b = b.seat(3);
  return b.at('precombatMain', { active: 0 }).build();
};

const flashbackOption = (g: ScenarioGame, name: string, seat: 0 | 1 = 0) => {
  const card = g.find({ name, zone: 'graveyard', seat })[0];
  return getLegalActions(g.state, 0).filter(
    (a) => a.kind === 'castSpell' && a.object === card?.id && a.alternative === 'flashback',
  );
};

const grant = (g: ScenarioGame, name: string) => {
  g.act(0).cast(GRANT, { targets: [{ name, zone: 'graveyard', seat: 0 }], pay: true });
  g.passAll();
};

test('the card validates, and the grant must name a target card for the turn', () => {
  expect(validateCard(GRANT_CARD)).toEqual([]);
  const bad = JSON.parse(
    JSON.stringify(GRANT_CARD).replace('"kind":"target","id":"t1"', '"kind":"this"'),
  ) as CardDefinition;
  expect(validateCard(bad).length).toBeGreaterThan(0);
});

describe('"target instant or sorcery card in your graveyard gains flashback until end of turn" (CR 702.34a, 611.2a)', () => {
  test.each([3, 4] as const)(
    '%i seats: the target is cast from the graveyard and exiled',
    (seats) => {
      const g = table(seats, [BOLT, DIVINATION]);
      expect(flashbackOption(g, BOLT)).toEqual([]);
      grant(g, BOLT);
      expect(flashbackOption(g, BOLT)).toHaveLength(1);
      // Only the named card got it, not the other card of the graveyard or that of an opponent.
      expect(flashbackOption(g, DIVINATION)).toEqual([]);
      expect(flashbackOption(g, DIVINATION, 1)).toEqual([]);
      g.act(0).cast(
        { name: BOLT, zone: 'graveyard', seat: 0 },
        { alternative: 'flashback', targets: [{ player: 2 }], pay: true },
      );
      g.passAll();
      g.expect.life(2, 37);
      g.expect.zone(BOLT, 'exile', { seat: 0 });
    },
  );

  test('the cost is the mana cost: without the mana it is not offered', () => {
    const g = scenario()
      .define(GRANT_CARD)
      .seat(0)
      .hand(GRANT)
      .graveyard(DIVINATION)
      .battlefield('Mountain')
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    grant(g, DIVINATION);
    // {2}{U} is not payable with the lone, tapped Mountain.
    expect(flashbackOption(g, DIVINATION)).toEqual([]);
  });

  test('it lasts until end of turn only', () => {
    const g = table(3, [BOLT]);
    grant(g, BOLT);
    expect(flashbackOption(g, BOLT)).toHaveLength(1);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(flashbackOption(g, BOLT)).toEqual([]);
  });

  test('a creature card of the graveyard is no legal target: the spell cannot be cast', () => {
    const g = table(3, [BEARS]);
    const spell = g.id({ name: GRANT, zone: 'hand', seat: 0 });
    expect(
      getLegalActions(g.state, 0).filter((a) => a.kind === 'castSpell' && a.object === spell),
    ).toEqual([]);
  });
});
