// Necrotic Ooze (issue 1012), run as written: "As long as this creature is on the battlefield, it has all activated abilities of all creature cards in all graveyards." (CR 613.1f, 404.1,
// 113.6, 602.2). The real card is read through the grammar; the creature cards in the graveyards are SYNTHETIC (their names start with "SYNTHETIC"), written with the wording of real cards.
import { getLegalActions, type ObjectId } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const OOZE_TEXT =
  'As long as this creature is on the battlefield, it has all activated abilities of all creature cards in all graveyards.';

const OOZE = parsed('Necrotic Ooze', 'Creature — Ooze', OOZE_TEXT, {
  manaCost: '{2}{B}{B}',
  colors: ['B'],
  power: '4',
  toughness: '3',
});

// A creature card with an ability that refers to itself ("~") and one that does not.
const GROWER = parsed(
  'SYNTHETIC Ooze Grower',
  'Creature — Beast',
  '{1}: ~ gets +2/+0 until end of turn.',
  { manaCost: '{1}{G}', colors: ['G'], power: '1', toughness: '1' },
);
const HEALER = parsed('SYNTHETIC Ooze Healer', 'Creature — Cleric', '{W}: You gain 3 life.', {
  manaCost: '{W}',
  colors: ['W'],
  power: '1',
  toughness: '1',
});
// Keyword, triggered and static abilities, none of which an Ooze gains.
const PLAIN = parsed(
  'SYNTHETIC Ooze Plain',
  'Creature — Bird',
  'Flying\nWhenever ~ attacks, you gain 1 life.\nOther creatures you control get +1/+1.',
  { manaCost: '{2}{W}', colors: ['W'], power: '2', toughness: '2' },
);
// A noncreature card with an activated ability: not "creature cards".
// Takes a creature card out of a graveyard.
const EXILER = parsed(
  'SYNTHETIC Ooze Exiler',
  'Instant',
  'Exile target creature card from a graveyard.',
  {
    manaCost: '{B}',
    colors: ['B'],
  },
);
const RELIC = parsed('SYNTHETIC Ooze Relic', 'Artifact', '{1}: You gain 1 life.', {
  manaCost: '{1}',
});

describe('Necrotic Ooze: the grammar', () => {
  test('the real card is fully supported through the grammar only', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'Necrotic Ooze',
        typeLine: 'Creature — Ooze',
        oracleText: OOZE_TEXT,
        manaCost: '{2}{B}{B}',
        power: '4',
        toughness: '3',
      }),
    );
    expect(imported.support.status).toBe('supported');
    expect(JSON.stringify(imported.definition.faces)).toContain('"allGraveyards":true');
  });
});

type Game = ReturnType<ReturnType<typeof base>['build']>;

const base = (seats: 2 | 3 | 4) => {
  const b = scenario({ seats })
    .define(OOZE)
    .define(GROWER)
    .define(HEALER)
    .define(PLAIN)
    .define(RELIC)
    .define(EXILER);
  return b;
};

/** The activate options the seat has for the object. */
const abilitiesOf = (g: Game, seat: number, id: ObjectId) =>
  getLegalActions(g.state, seat).filter((a) => a.kind === 'activate' && a.object === id);

const oozeId = (g: Game, seat = 0): ObjectId =>
  g.id({ name: 'Necrotic Ooze', zone: 'battlefield', seat });

describe('Necrotic Ooze: abilities of the creature cards in all graveyards', () => {
  test('gains the ability of a creature card in your graveyard and one in an opponent graveyard, and a card leaving takes it away (3 seats)', () => {
    const g = base(3)
      .seat(0)
      .battlefield('Necrotic Ooze', 'Plains', 'Plains', 'Forest')
      .graveyard(GROWER.name)
      .seat(1)
      .graveyard(HEALER.name)
      .seat(2)
      .graveyard('Grizzly Bears')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const ooze = oozeId(g);
    expect(abilitiesOf(g, 0, ooze)).toHaveLength(2);
    g.expect.invariants();
    // The gained ability works with the Ooze as its source and the Ooze as "~": +2/+0 for {1} (CR 602.2, 113.6).
    g.expect.pt('Necrotic Ooze', 4, 3);
    g.act(0).activate('Necrotic Ooze', { ability: 1, pay: true });
    g.passAll();
    g.expect.pt('Necrotic Ooze', 6, 3);
    // The other gained ability: {W}: you gain 3 life, paid and resolved with the Ooze as the source.
    const before = g.state.seats[0]?.life;
    g.act(0).activate('Necrotic Ooze', { ability: 2, pay: true });
    g.passAll();
    expect(g.state.seats[0]?.life).toBe((before ?? 0) + 3);
    g.expect.invariants();
  });

  test('an ability goes away when its card leaves the graveyard', () => {
    const g = base(2)
      .seat(0)
      .hand(EXILER.name)
      .battlefield('Necrotic Ooze', 'Forest', 'Swamp')
      .graveyard(GROWER.name)
      .seat(1)
      .library('Forest')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const ooze = oozeId(g);
    expect(abilitiesOf(g, 0, ooze)).toHaveLength(1);
    g.act(0).cast(EXILER.name, { targets: [GROWER.name], pay: true });
    g.passAll();
    g.expect.zone(GROWER.name, 'exile', { seat: 0 });
    expect(abilitiesOf(g, 0, ooze)).toHaveLength(0);
    g.expect.invariants();
  });

  test('keywords, triggered and static abilities and noncreature cards give nothing', () => {
    const g = base(2)
      .seat(0)
      .battlefield('Necrotic Ooze')
      .graveyard(PLAIN.name, RELIC.name)
      .seat(1)
      .graveyard(PLAIN.name, RELIC.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(abilitiesOf(g, 0, oozeId(g))).toHaveLength(0);
    g.expect.pt('Necrotic Ooze', 4, 3);
    g.expect.invariants();
  });

  test('with no creature cards in any graveyard it has no ability', () => {
    const g = base(4)
      .seat(0)
      .battlefield('Necrotic Ooze')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(abilitiesOf(g, 0, oozeId(g))).toHaveLength(0);
  });

  test('abilities of cards in a graveyard are not gained while the Ooze is not on the battlefield', () => {
    const g = base(2)
      .seat(0)
      .hand('Necrotic Ooze')
      .graveyard(GROWER.name)
      .seat(1)
      .library('Forest')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const inHand = g.id({ name: 'Necrotic Ooze', zone: 'hand', seat: 0 });
    expect(abilitiesOf(g, 0, inHand)).toHaveLength(0);
  });

  test('two Oozes each have the abilities of the cards only: no loop, no copy of each other abilities (4 seats)', () => {
    const g = base(4)
      .seat(0)
      .battlefield('Necrotic Ooze', 'Necrotic Ooze', 'Forest', 'Plains')
      .graveyard(GROWER.name)
      .seat(2)
      .graveyard(HEALER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    // Two creature cards in graveyards: each Ooze has exactly two activated abilities, not more.
    const [first, second] = g.find({ name: 'Necrotic Ooze', zone: 'battlefield' });
    if (first === undefined || second === undefined) throw new Error('two Oozes expected');
    expect(abilitiesOf(g, 0, first.id)).toHaveLength(2);
    expect(abilitiesOf(g, 0, second.id)).toHaveLength(2);
    g.act(0).activate(
      { name: 'Necrotic Ooze', zone: 'battlefield', nth: 0 },
      { ability: 1, pay: true },
    );
    g.passAll();
    g.expect.invariants();
  });
});
