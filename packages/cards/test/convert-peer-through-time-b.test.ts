// Crown of Doom, Infinite Reflection, Phyrexian Ingester and Well of Ideas (issue 235). The REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with
// no override and are played at a table of three seats. Pins: CR 102.1, 102.2, 115.1, 202.3, 207.2c, 208.1, 508.1b, 603.2b, 603.6a, 604.3, 607.2a, 608.2h, 613.4c,
// 614.12, 616.1, 707.2 and the rulings of 2012-05-01 (Infinite Reflection), 2014-11-07 (Crown of Doom) and 2016-06-08 (Phyrexian Ingester).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { getView, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const CROWN = real('Crown of Doom');
const REFLECTION = real('Infinite Reflection');
const INGESTER = real('Phyrexian Ingester');
const WELL = real('Well of Ideas');
const CARDS = [CROWN, REFLECTION, INGESTER, WELL];

// SYNTHETIC: a creature that may enter as a copy of any creature, a noncreature card that may do the same, and Phyrexian Ingester's lines on an artifact.
const synthetic = (
  name: string,
  types: CardDefinition['faces'][number]['types'],
  abilities: CardDefinition['faces'][number]['abilities'],
): CardDefinition => {
  const [face] = INGESTER.faces;
  if (face === undefined) throw new Error('no face');
  return {
    ...INGESTER,
    name,
    faces: [
      {
        ...face,
        name,
        types,
        subtypes: [],
        power: types.includes('creature') ? 1 : null,
        toughness: types.includes('creature') ? 1 : null,
        manaCost: face.manaCost,
        abilities,
      },
    ],
  };
};
const AS_COPY: CardDefinition['faces'][number]['abilities'] = [
  {
    kind: 'replacement',
    replacement: {
      kind: 'entersAsCopy',
      what: { types: ['creature'] },
      optional: true,
      duration: 'permanent',
      addSubtypes: ['Zombie'],
    },
  },
];
const CLONE = synthetic('SYNTHETIC Clone', ['creature'], AS_COPY);
const MIRROR = synthetic('SYNTHETIC Mirror', ['enchantment'], AS_COPY);
const ENGINE_CAR: CardDefinition = synthetic('SYNTHETIC Car', ['artifact'], []);
const CAR: CardDefinition = {
  ...ENGINE_CAR,
  faces: ENGINE_CAR.faces.map((f) => ({ ...f, subtypes: ['Vehicle'], power: 3, toughness: 3 })),
};
const HOARDER = synthetic(
  'SYNTHETIC Hoarder',
  ['creature'],
  (INGESTER.faces[0]?.abilities ?? []).map((a) =>
    a.kind !== 'triggered'
      ? a
      : {
          ...a,
          targets: [
            {
              id: 't1',
              what: { kind: 'object', filter: { zone: 'battlefield', types: ['artifact'] } },
            },
          ],
        },
  ),
);

const LIBRARY = Array.from({ length: 30 }, () => 'Plains');
const BEARS = 'Grizzly Bears'; // 2/2
const ANGEL = 'Serra Angel'; // 4/4
const SPIDER = 'Giant Spider'; // 2/4
const ELVES = 'Llanowar Elves';

const base = () => {
  let s = scenario({ seats: 3 });
  for (const card of [...CARDS, CLONE, MIRROR, HOARDER, CAR]) s = s.define(card);
  for (const seat of [0, 1, 2] as const) s = s.seat(seat).library(...LIBRARY);
  return s;
};

const lands = (n: number) => Array.from({ length: n }, () => 'Island');

const onBattlefield = (g: ScenarioGame) => getView(g.state, 0).battlefield;

/** The names of the creatures `seat` controls, each with its power and toughness. */
const creatures = (g: ScenarioGame, seat: number): string[] =>
  onBattlefield(g)
    .filter((o) => o.controller === seat && o.types.includes('creature'))
    .map((o) => `${o.name} ${o.power}/${o.toughness}`);

const controllerOfName = (g: ScenarioGame, name: string): number | undefined =>
  onBattlefield(g).find((o) => o.name === name)?.controller;

test('the cards are valid', () => {
  for (const card of CARDS) expect(validateCard(card)).toEqual([]);
});

describe('Well of Ideas', () => {
  const game = () =>
    base()
      .seat(0)
      .hand(WELL.name)
      .battlefield(...lands(6))
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('two cards as it enters, one extra for each other player in their draw step, two extra for you', () => {
    const g = game();
    g.act(0).cast(WELL.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 2);
    g.advanceTo('precombatMain', { turn: 'next', attack: false });
    g.passAll();
    // Seat 1: the draw of the turn and one more.
    g.expect.handSize(1, 2);
    g.advanceTo('precombatMain', { turn: 'next', attack: false });
    g.passAll();
    g.expect.handSize(2, 2);
    g.advanceTo('precombatMain', { turn: 'next', attack: false });
    g.passAll();
    // Seat 0: its draw and two more (one of the three may be discarded for hand size only at cleanup).
    g.expect.handSize(0, 5);
  });
});

describe('Crown of Doom', () => {
  const game = (active: 0 | 1 = 0) =>
    base()
      .seat(0)
      .battlefield(CROWN.name, ...lands(4))
      .seat(1)
      .battlefield(BEARS, ...lands(2))
      .at('precombatMain', { active, turn: 1 })
      .build();

  test('the owner is not a legal target; another player gains control of it (ruling of 2014-11-07)', () => {
    const g = game();
    expect(() =>
      g
        .act(0)
        .activate(CROWN.name)
        .targets([{ player: 0 }]),
    ).toThrow();
  });

  test('another player gains control of it', () => {
    const g = game();
    g.act(0)
      .activate(CROWN.name)
      .targets([{ player: 2 }])
      .pay();
    g.passAll();
    expect(controllerOfName(g, CROWN.name)).toBe(2);
  });

  test('a player who is not the owner may give it to anyone but the owner, on their own turn', () => {
    const g = game();
    g.act(0)
      .activate(CROWN.name)
      .targets([{ player: 1 }])
      .pay();
    g.passAll();
    g.expect.illegal(1, { activate: CROWN.name });
    g.advanceTo('precombatMain', { turn: 'next', attack: false });
    g.act(1)
      .activate(CROWN.name)
      .targets([{ player: 2 }])
      .pay();
    g.passAll();
    expect(controllerOfName(g, CROWN.name)).toBe(2);
  });

  test('a creature that attacks the controller gets +2/+0', () => {
    const g = game(1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).declareAttackers([{ attacker: BEARS, target: { player: 0 } }]);
    g.passAll();
    g.expect.pt(BEARS, 4, 2);
  });
});

describe('Phyrexian Ingester', () => {
  const cast = (target: string) => {
    const g = base()
      .seat(0)
      .hand(INGESTER.name)
      .battlefield(...lands(7))
      .seat(1)
      .battlefield(ANGEL, SPIDER)
      .seat(2)
      .battlefield(ELVES)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(INGESTER.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(target);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    return g;
  };

  test('it gets the power and the toughness of the exiled creature card', () => {
    const g = cast(ANGEL);
    g.expect.zone(ANGEL, 'exile');
    g.expect.pt(INGESTER.name, 7, 7);
  });

  test('a card that is not a creature card gives nothing (ruling of 2016-06-08)', () => {
    const g = base()
      .seat(0)
      .hand(HOARDER.name)
      .battlefield(...lands(7))
      .seat(1)
      .battlefield(CAR.name)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(HOARDER.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone(CAR.name, 'exile');
    g.expect.zone(HOARDER.name, 'battlefield');
    g.expect.pt(HOARDER.name, 1, 1);
  });

  test('declining the exile gives nothing', () => {
    const g = base()
      .seat(0)
      .hand(INGESTER.name)
      .battlefield(...lands(7))
      .seat(1)
      .battlefield(ANGEL)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(INGESTER.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(ANGEL);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.pt(INGESTER.name, 3, 3);
  });

  test('power and toughness are read apart', () => {
    const g = cast(SPIDER);
    g.expect.pt(INGESTER.name, 5, 7);
  });
});

describe('Infinite Reflection', () => {
  const game = (hand: readonly string[] = [REFLECTION.name]) =>
    base()
      .seat(0)
      .hand(...hand)
      .battlefield(...lands(12), 'Forest', BEARS, ELVES)
      .seat(1)
      .battlefield(ANGEL, BEARS)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  const enchant = (g: ScenarioGame) => {
    g.act(0).cast(`${REFLECTION.name}[0]`, {
      pay: true,
      targets: [{ name: ANGEL, zone: 'battlefield', seat: 1 }],
    });
    g.passAll();
  };

  test('each other nontoken creature you control becomes a copy of the enchanted creature, others do not', () => {
    const g = game();
    enchant(g);
    expect(creatures(g, 0)).toEqual([`${ANGEL} 4/4`, `${ANGEL} 4/4`]);
    expect(creatures(g, 1)).toEqual([`${ANGEL} 4/4`, `${BEARS} 2/2`]);
  });

  test('a creature that enters later enters as a copy', () => {
    const g = game([REFLECTION.name, ELVES]);
    enchant(g);
    g.act(0).cast(`${ELVES}[0]`, { pay: true });
    g.passAll();
    expect(creatures(g, 0)).toEqual([`${ANGEL} 4/4`, `${ANGEL} 4/4`, `${ANGEL} 4/4`]);
  });

  test('the copies stay when the Aura leaves with the enchanted creature (ruling of 2012-05-01)', () => {
    const g = base()
      .seat(0)
      .hand(REFLECTION.name)
      .battlefield(...lands(6), BEARS)
      .seat(1)
      .battlefield('Mountain', 'Mountain', ANGEL)
      .hand('Lightning Bolt', 'Lightning Bolt')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(REFLECTION.name, { pay: true, targets: [{ name: ANGEL, seat: 1 }] });
    g.passAll();
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt[0]', { pay: true, targets: [{ name: ANGEL, seat: 1 }] });
    g.passAll();
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { pay: true, targets: [{ name: ANGEL, seat: 1 }] });
    g.passAll();
    g.expect.zone(REFLECTION.name, 'graveyard');
    expect(creatures(g, 0)).toEqual([`${ANGEL} 4/4`]);
  });

  test('the creature the Aura entered attached to is copied even if it died before the trigger resolved (ruling of 2012-05-01)', () => {
    const g = base()
      .seat(0)
      .hand(REFLECTION.name)
      .battlefield(...lands(6), BEARS)
      .seat(1)
      .battlefield('Mountain', 'Mountain', SPIDER)
      .hand('Lightning Bolt', 'Lightning Bolt')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(REFLECTION.name, { pay: true, targets: [SPIDER] });
    // The Aura spell resolves, then the trigger waits.
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt[0]', { pay: true, targets: [SPIDER] });
    g.passAll();
    expect(creatures(g, 0)).toEqual([`${SPIDER} 2/4`]);
  });

  test('a creature with an "enter as a copy" of its own enters as the enchanted creature and is not asked (ruling of 2012-05-01)', () => {
    const g = game([REFLECTION.name, CLONE.name]);
    enchant(g);
    g.act(0).cast(CLONE.name, { pay: true });
    g.passAll();
    // Neither is anything of its own copy ability applied, its "it's a Zombie" included.
    expect(onBattlefield(g).filter((o) => o.subtypes.includes('Zombie'))).toEqual([]);
    expect(creatures(g, 0)).toEqual([`${ANGEL} 4/4`, `${ANGEL} 4/4`, `${ANGEL} 4/4`]);
  });

  test('a card that is no creature until it copies one is replaced by the enchanted creature too (CR 616.1)', () => {
    const g = game([REFLECTION.name, MIRROR.name]);
    enchant(g);
    g.act(0).cast(MIRROR.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: BEARS, seat: 1 });
    g.passAll();
    expect(creatures(g, 0)).toEqual([`${ANGEL} 4/4`, `${ANGEL} 4/4`, `${ANGEL} 4/4`]);
  });

  test('with two Auras the controller chooses whose creature it enters as', () => {
    const g = game([REFLECTION.name, `${REFLECTION.name}`, ELVES]);
    enchant(g);
    g.act(0).cast(`${REFLECTION.name}[0]`, {
      pay: true,
      targets: [{ name: BEARS, zone: 'battlefield', seat: 1 }],
    });
    g.passAll();
    g.act(0).cast(`${ELVES}[0]`, { pay: true });
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents({ name: ANGEL, zone: 'battlefield', seat: 1 });
    g.passAll();
    expect(creatures(g, 0).filter((c) => c === `${ANGEL} 4/4`)).toHaveLength(1);
  });
});
