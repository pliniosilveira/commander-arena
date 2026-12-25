// Three cards of the Feline Ferocity deck (issue 216), read from their real Oracle text and run by the engine at three seats. Pins: CR 113.6b (an ability that also works from the
// command zone), 608.2h (the X of "where X is its power" is read once, as the ability resolves), 107.3f and 118.3 (paying {X} with X 0 is paying), 701.23 (a search), 201.2 (a name),
// 508.5 (the defending player). The other creatures and the {0} Equipment are SYNTHETIC.
import { type CardDefinition, getView, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard } from '../src/index';
import { real } from './agatha-helpers';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const ARAHBO = real('Arahbo, Roar of the World');
const SMITH = real('Taj-Nar Swordsmith');
const NAZAHN = real('Nazahn, Revered Bladesmith');
const HAMMER = real('Hammer of Nazahn');
const GREAVES = real('Lightning Greaves');
const CLAMP = real('Skullclamp');
const FILLER = Array.from({ length: 6 }, () => 'Plains');

function synthetic(
  name: string,
  typeLine: string,
  manaCost: string,
  power: string | null,
  toughness: string | null,
  oracleText = '',
): CardDefinition {
  const golden = {
    oracleId: name,
    name,
    layout: 'normal',
    colorIdentity: [],
    faces: [
      {
        name,
        manaCost,
        typeLine,
        oracleText,
        power,
        toughness,
        loyalty: null,
        defense: null,
        colors: [],
      },
    ],
  };
  const imported = importCard(fromGoldenCard(golden as never), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const CAT = synthetic('SYNTHETIC House Cat', 'Creature — Cat', '{1}{W}', '2', '2');
const WEAK = synthetic('SYNTHETIC Weak Cat', 'Creature — Cat', '{1}{W}', '0', '8');
const DOG = synthetic('SYNTHETIC House Dog', 'Creature — Dog', '{1}{W}', '2', '2');
const PEBBLE = synthetic(
  'SYNTHETIC Pebble Blade',
  'Artifact — Equipment',
  '{0}',
  null,
  null,
  'Equipped creature gets +1/+1.\nEquip {1}',
);

function table(): ReturnType<typeof scenario> {
  const b = scenario({ seats: 3 })
    .define(ARAHBO)
    .define(SMITH)
    .define(NAZAHN)
    .define(HAMMER)
    .define(GREAVES)
    .define(CLAMP)
    .define(CAT)
    .define(WEAK)
    .define(DOG)
    .define(PEBBLE);
  for (let s = 0; s < 3; s += 1) b.seat(s).library(...FILLER);
  return b;
}

const start = (b: ReturnType<typeof scenario>) =>
  b.at('precombatMain', { active: 0, turn: 3 }).build();

const hasTrample = (g: ScenarioGame, name: string): boolean =>
  JSON.stringify(
    getView(g.state, 0).battlefield.find((permanent) => permanent.name === name)?.keywords,
  ).includes('trample');

describe('Arahbo, Roar of the World', () => {
  function attackWith(cat: string, counters?: number): ScenarioGame {
    const b = table();
    b.seat(0)
      .battlefield(ARAHBO.name)
      .battlefield(cat, counters === undefined ? {} : { counters: { '-1/-1': counters } })
      .battlefield('Plains', { count: 2 })
      .battlefield('Forest');
    const g = start(b);
    // CR 507.1: the eminence ability targets the cat at the beginning of combat.
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: cat, target: { player: 2 } }]);
    g.passAll();
    return g;
  }

  test('from the command zone, eminence gives another Cat +3/+3', () => {
    const b = table();
    b.seat(0).commander(ARAHBO.name).battlefield(CAT.name);
    const g = start(b);
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.expect.pt(CAT.name, 5, 5);
  });

  test('paying {1}{G}{W}: trample and +X/+X, X its power as the ability resolves', () => {
    const g = attackWith(CAT.name);
    g.act(0).accept();
    g.act(0).payAuto();
    g.passAll();
    // 2/2, +3/+3 from eminence, then X = 5.
    g.expect.pt(CAT.name, 10, 10);
    expect(hasTrample(g, CAT.name)).toBe(true);
  });

  test('declining: no trample, no bonus', () => {
    const g = attackWith(CAT.name);
    g.act(0).decline();
    g.passAll();
    g.expect.pt(CAT.name, 5, 5);
  });

  test('a Cat with negative power: X is 0 (the ruling of 2017-08-25)', () => {
    // 0/8 with four -1/-1 counters is -4/4, and -1/7 after eminence: X = 0, not -1.
    const g = attackWith(WEAK.name, 4);
    g.expect.pt(WEAK.name, -1, 7);
    g.act(0).accept();
    g.act(0).payAuto();
    g.passAll();
    g.expect.pt(WEAK.name, -1, 7);
    expect(hasTrample(g, WEAK.name)).toBe(true);
  });

  test('Arahbo and a non-Cat attacking ask nothing', () => {
    const b = table();
    b.seat(0).battlefield(ARAHBO.name).battlefield(DOG.name).battlefield('Plains', { count: 3 });
    const g = start(b);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: ARAHBO.name, target: { player: 1 } },
      { attacker: DOG.name, target: { player: 2 } },
    ]);
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    expect(g.state.pending?.kind).not.toBe('payMana');
  });
});

describe('Taj-Nar Swordsmith', () => {
  function cast(lands: number): ScenarioGame {
    const b = table();
    b.seat(0)
      .hand(SMITH.name)
      .battlefield('Plains', { count: 4 + lands })
      .library(PEBBLE.name, GREAVES.name, HAMMER.name, CLAMP.name, 'Plains');
    const g = start(b);
    g.act(0).cast(SMITH.name, { pay: true });
    g.passAll();
    return g;
  }
  const offered = (g: ScenarioGame): string[] => {
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`not searching: ${d?.kind}`);
    return d.legal.map((id) => {
      const card = g.state.objects[id]?.card;
      const definition = card ? g.state.cards[card]?.definition : undefined;
      return definition === undefined ? '' : (g.state.definitions[definition]?.name ?? '');
    });
  };

  test('zeroPays goes with "If you do" only', () => {
    const face = SMITH.faces[0];
    const enters = face?.abilities.find((a) => a.kind === 'triggered');
    if (face === undefined || enters?.kind !== 'triggered') throw new Error('no trigger');
    const bad = {
      ...SMITH,
      faces: [
        {
          ...face,
          abilities: [{ ...enters, effect: { kind: 'payAnyAmount', symbol: '1', zeroPays: true } }],
        },
      ],
    };
    expect(JSON.stringify(validateCard(bad as never))).toContain('zeroPays');
  });

  test('paying {X} 2: finds Equipment with mana value 2 or less and puts it onto the battlefield', () => {
    const g = cast(2);
    g.act(0).accept();
    g.act(0).chooseX(2);
    g.act(0).payAuto();
    expect(offered(g).sort()).toEqual([GREAVES.name, CLAMP.name, PEBBLE.name].sort());
    g.act(0).chooseCards(GREAVES.name);
    g.passAll();
    g.expect.zone(GREAVES.name, 'battlefield');
    g.expect.invariants();
  });

  test('paying {0} is paying: only the {0} Equipment is offered (CR 107.3f, 118.3)', () => {
    const g = cast(2);
    g.act(0).accept();
    g.act(0).chooseX(0);
    expect(offered(g)).toEqual([PEBBLE.name]);
    g.act(0).chooseCards(PEBBLE.name);
    g.expect.zone(PEBBLE.name, 'battlefield');
  });

  test('with no mana left, the offer is still made and X is 0', () => {
    const g = cast(0);
    g.act(0).accept();
    expect(offered(g)).toEqual([PEBBLE.name]);
  });

  test('declining searches nothing', () => {
    const g = cast(2);
    g.act(0).decline();
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(PEBBLE.name, 'library');
  });
});

describe('Nazahn, Revered Bladesmith', () => {
  function enters(): ScenarioGame {
    const b = table();
    b.seat(0)
      .hand(NAZAHN.name)
      .battlefield('Plains', { count: 5 })
      .battlefield('Forest')
      .library(HAMMER.name, GREAVES.name, 'Plains');
    const g = start(b);
    g.act(0).cast(NAZAHN.name, { pay: true });
    g.passAll();
    return g;
  }

  test('a card named Hammer of Nazahn goes onto the battlefield', () => {
    const g = enters();
    g.act(0).chooseCards(HAMMER.name);
    g.expect.zone(HAMMER.name, 'battlefield');
    g.expect.invariants();
  });

  test('another Equipment goes to the hand', () => {
    const g = enters();
    g.act(0).chooseCards(GREAVES.name);
    g.passAll();
    g.expect.zone(GREAVES.name, 'hand');
  });

  /** Seat 0 attacks seat 2 with an equipped Cat, and seat 1 with an unequipped Nazahn. */
  function attacks(defenderHasCreature: boolean): ScenarioGame {
    const b = table();
    b.seat(0)
      .battlefield(NAZAHN.name)
      .battlefield(CAT.name, { label: 'mine' })
      .battlefield(GREAVES.name, { attachedTo: 'mine' });
    b.seat(1).battlefield(DOG.name);
    if (defenderHasCreature) b.seat(2).battlefield(WEAK.name);
    const g = start(b);
    g.advanceTo('declareAttackers');
    // Nazahn attacks seat 1 first: the defending player of the ability is the equipped Cat's (the ruling of 2017-08-25).
    g.act(0).declareAttackers([
      { attacker: NAZAHN.name, target: { player: 1 } },
      { attacker: 'mine', target: { player: 2 } },
    ]);
    return g;
  }

  test('an equipped attacker taps a creature of the player it attacks (CR 508.5)', () => {
    const g = attacks(true);
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    g.act(0).accept();
    g.expect.tapped(WEAK.name);
    g.expect.tapped(DOG.name, false);
  });

  test('a creature of another opponent is no target', () => {
    const g = attacks(false);
    expect(g.state.stack).toHaveLength(0);
    g.expect.tapped(DOG.name, false);
  });
});
