// Avengers Assemble deck, group "mana-costs": Avenge and Heroic Return (cost reductions that read who attacked you), Heroic Return and Winter
// Soldier ("if a Hero enters this way, it enters with additional +1/+1 counters"), Avengers Tower and Plaza of Heroes (restricted mana), Photon
// (any one color, that much mana, until end of turn). The first block imports the REAL Oracle text of each card from the golden corpus; the rest
// run them through `applyAction` with the scenario DSL. Pins: CR 508.6 and 506.3 (attacking a player), CR 614.1c (enters with counters),
// CR 106.6 (restricted mana), CR 205.4a (legendary).
import { readFileSync } from 'node:fs';
import { type CardDefinition, getView, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

const real = (name: string): CardDefinition => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
};

const FILLER = Array.from({ length: 12 }, () => 'Plains');

const AVENGE = real('Avenge');
const HEROIC = real('Heroic Return');
const SOLDIER = real('Winter Soldier, Reborn Avenger');
const TOWER = real('Avengers Tower');
const PLAZA = real('Plaza of Heroes');
const PHOTON = real('Photon, Mighty Marvel');

const BEAR = parsed('SYNTHETIC MC Bear', 'Creature — Bear', '', {
  manaCost: '{R}',
  power: '1',
  toughness: '1',
});
const HERO = parsed('SYNTHETIC MC Hero', 'Creature — Human Hero', '', {
  manaCost: '{1}',
  power: '1',
  toughness: '1',
});
const SHIFTER = parsed('SYNTHETIC MC Changeling', 'Creature — Shapeshifter', 'Changeling', {
  manaCost: '{1}',
  power: '1',
  toughness: '1',
});
const WBEAR = parsed('SYNTHETIC MC White Bear', 'Creature — Bear', '', {
  manaCost: '{W}',
  power: '1',
  toughness: '1',
});
const LEGEND = parsed('SYNTHETIC MC Legend', 'Legendary Creature — Human', '', {
  manaCost: '{W}',
  colors: ['W'],
  power: '1',
  toughness: '1',
});

const castCostOf = (
  g: ReturnType<ReturnType<typeof scenario>['build']>,
  seat: 0 | 1 | 2,
  name: string,
) => getView(g.state, seat).seats[seat]?.hand?.find((c) => c.name === name)?.castCost;

describe('the real cards, whole', () => {
  test('all six are supported', () => {
    expect([AVENGE, HEROIC, SOLDIER, TOWER, PLAZA, PHOTON]).toHaveLength(6);
  });
});

describe('the grammar', () => {
  test('"a player attacked you during their last turn" is a condition of the cost reduction', () => {
    const { abilities } = readAll(
      '~ costs {2} less to cast if a player attacked you during their last turn.',
      'sorcery',
    );
    expect(JSON.stringify(abilities)).toContain('playerAttackedYouLastTurn');
  });

  test.each([
    ['this turn', 'if a player attacked you this turn'],
    ['an opponent controlling a creature', 'if an opponent attacked you'],
  ])('near miss: %s is not read', (_what, cond) => {
    expect(dropped(`~ costs {2} less to cast ${cond}.`, 'sorcery')).toBeDefined();
  });

  test('a Hero rider needs a creature type', () => {
    expect(
      dropped(
        'Return target creature card from your graveyard to the battlefield. If a Banana enters this way, it enters with two additional +1/+1 counters on it.',
        'sorcery',
      ),
    ).toBeDefined();
  });
});

describe('Avenge: costs {2} less after a player attacked me in their last turn', () => {
  const build = (seats: 2 | 3, attackTarget: 0 | 1 | 2) => {
    let b = scenario({ seats });
    b = b.define(AVENGE).define(BEAR);
    b.seat(0)
      .hand(AVENGE.name)
      .battlefield(BEAR.name)
      .library(...FILLER);
    b.seat(1)
      .battlefield(BEAR.name)
      .library(...FILLER);
    if (seats === 3) b.seat(2).library(...FILLER);
    const g = b.at('precombatMain', { active: 1, turn: 1 }).build();
    g.advanceTo('declareAttackers');
    g.act(1).attack(BEAR.name, { player: attackTarget });
    g.advanceTo('end');
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    return g;
  };

  test('before anything attacked me, the full cost', () => {
    const g = scenario()
      .define(AVENGE)
      .seat(0)
      .hand(AVENGE.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    expect(castCostOf(g, 0, AVENGE.name)).toEqual(['4', 'W', 'W']);
  });

  test('a player attacked me in their last turn: {2} less', () => {
    const g = build(2, 0);
    expect(castCostOf(g, 0, AVENGE.name)).toEqual(['2', 'W', 'W']);
  });

  test('with three seats, an attack on the third seat does not count for me', () => {
    const g = build(3, 2);
    expect(castCostOf(g, 0, AVENGE.name)).toEqual(['4', 'W', 'W']);
  });

  test('with three seats, an attack on me counts', () => {
    const g = build(3, 0);
    expect(castCostOf(g, 0, AVENGE.name)).toEqual(['2', 'W', 'W']);
  });
});

describe('Heroic Return: cheaper while a creature attacks me; Heroes come back bigger', () => {
  test('a creature attacking me this combat: {2} less; one attacking another seat: not', () => {
    for (const [target, expected] of [
      [0, ['3', 'W']],
      [2, ['5', 'W']],
    ] as const) {
      const b = scenario({ seats: 3 }).define(HEROIC).define(BEAR);
      b.seat(0)
        .hand(HEROIC.name)
        .library(...FILLER);
      b.seat(1)
        .battlefield(BEAR.name)
        .library(...FILLER);
      b.seat(2).library(...FILLER);
      const g = b.at('precombatMain', { active: 1, turn: 1 }).build();
      expect(castCostOf(g, 0, HEROIC.name)).toEqual(['5', 'W']);
      g.advanceTo('declareAttackers');
      g.act(1).attack(BEAR.name, { player: target });
      g.advanceTo('declareBlockers');
      expect(castCostOf(g, 0, HEROIC.name)).toEqual(expected);
    }
  });

  const returnWith = (name: string) => {
    const g = scenario()
      .define(HEROIC)
      .define(HERO)
      .define(BEAR)
      .define(SHIFTER)
      .seat(0)
      .hand(HEROIC.name)
      .graveyard(name)
      .battlefield('Plains', { count: 6 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(HEROIC.name, { pay: true, targets: [name] });
    g.passAll();
    return g;
  };

  test('a Hero enters with two +1/+1 counters', () => {
    const g = returnWith(HERO.name);
    expect(g.object({ name: HERO.name }).counters['+1/+1'] ?? 0).toBe(2);
  });

  test('a changeling is a Hero too', () => {
    const g = returnWith(SHIFTER.name);
    expect(g.object({ name: SHIFTER.name }).counters['+1/+1'] ?? 0).toBe(2);
  });

  test('a non-Hero enters with no counters', () => {
    const g = returnWith(BEAR.name);
    g.expect.zone(BEAR.name, 'battlefield');
    expect(g.object({ name: BEAR.name }).counters['+1/+1'] ?? 0).toBe(0);
  });
});

describe('Winter Soldier: attacks, return a creature with mana value at most its power', () => {
  test('a Hero returns with one additional counter', () => {
    const g = scenario()
      .define(SOLDIER)
      .define(HERO)
      .seat(0)
      .battlefield(SOLDIER.name)
      .graveyard(HERO.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(SOLDIER.name);
    g.passAll();
    g.expect.zone(HERO.name, 'battlefield');
    expect(g.object({ name: HERO.name }).counters['+1/+1'] ?? 0).toBe(1);
  });
});

describe('Avengers Tower: mana for Hero spells and Hero abilities only', () => {
  test('its mana pays a Hero spell but not a non-Hero spell', () => {
    const build = () =>
      scenario()
        .define(TOWER)
        .define(HERO)
        .define(BEAR)
        .seat(0)
        .hand(HERO.name, BEAR.name)
        .battlefield(TOWER.name)
        .library(...FILLER)
        .seat(1)
        .library(...FILLER)
        .at('precombatMain', { active: 0, turn: 1 })
        .build();
    const ok = build();
    ok.act(0).cast(HERO.name, { pay: true });
    ok.passAll();
    ok.expect.zone(HERO.name, 'battlefield');
    const bad = build();
    expect(() => {
      bad.act(0).cast(BEAR.name, { pay: true });
    }).toThrow();
  });
});

describe('Plaza of Heroes: legendary spells, any color among my legendary permanents', () => {
  const build = (battlefield: string[]) =>
    scenario()
      .define(PLAZA)
      .define(LEGEND)
      .define(BEAR)
      .seat(0)
      .hand(LEGEND.name, BEAR.name)
      .battlefield(PLAZA.name, ...battlefield)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('with a legendary permanent, its mana pays a legendary spell', () => {
    const g = build([LEGEND.name]);
    g.act(0).cast(LEGEND.name, { pay: true });
    g.passAll();
    expect(g.find({ name: LEGEND.name }).filter((o) => o.zone === 'battlefield')).toHaveLength(2);
  });

  test('its mana does not pay a non-legendary spell', () => {
    const g = build([LEGEND.name]);
    expect(() => {
      g.act(0).cast(BEAR.name, { pay: true });
    }).toThrow();
  });

  test('"any color among legendary permanents you control": white from a white legend pays a white spell, nothing without one', () => {
    const build2 = (battlefield: string[]) =>
      scenario()
        .define(PLAZA)
        .define(LEGEND)
        .define(WBEAR)
        .seat(0)
        .hand(WBEAR.name)
        .battlefield(PLAZA.name, ...battlefield)
        .library(...FILLER)
        .seat(1)
        .library(...FILLER)
        .at('precombatMain', { active: 0, turn: 1 })
        .build();
    const ok = build2([LEGEND.name]);
    ok.act(0).cast(WBEAR.name, { pay: true });
    ok.passAll();
    ok.expect.zone(WBEAR.name, 'battlefield');
    const none = build2([]);
    expect(() => {
      none.act(0).cast(WBEAR.name, { pay: true });
    }).toThrow();
  });
});

describe('Photon: combat damage, that much mana of one color until end of turn', () => {
  test('it deals combat damage: choose a color, get that much mana that lasts past the step', () => {
    const g = scenario()
      .define(PHOTON)
      .seat(0)
      .battlefield(PHOTON.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(PHOTON.name);
    g.advanceTo('declareBlockers');
    g.passAll();
    // The trigger is on the stack; resolving it asks for the color.
    g.pass(g.deciding);
    g.pass(g.deciding);
    g.choose(0, { kind: 'chooseOption', option: '{R}' });
    const red = () => g.state.seats[0]?.manaPool.filter((m) => m.color === 'R').length ?? -1;
    expect(red()).toBe(2);
    g.advanceTo('postcombatMain');
    expect(red()).toBe(2);
    g.advanceTo('end');
    g.passAll();
    expect(red()).toBe(0);
  });
});
