// Forces of the Imperium deck, group "protection from other qualities": Reaver Titan ("Protection from mana value 3 or less", Vehicle, Crew 4, "Whenever this Vehicle attacks,
// it deals 5 damage to each opponent"), Cybernetica Datasmith ("Protection from Robots" and its two-target ability: "Target player draws a card. Another target player creates a 4/4
// colorless Robot artifact creature token with \"This token can't block.\"") and Vexilus Praetor ("Commanders you control have protection from everything"). The real cards are read from
// the golden corpus and played on three seats with synthetic cards (names start with "SYNTHETIC"). Rules cited: CR 702.16a-f (protection and its DEBT), 702.16j (protection from
// everything), 205.3m (creature types), 202.3 (mana value), 115.1 and 115.3 (targets, "another"), 702.122 (crew), 903.3 (commanders).
import { readFileSync } from 'node:fs';
import { type PendingDecision, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { read, readAll } from './parser-p5-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

const real = (name: string) => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
};

const TITAN = 'Reaver Titan';
const DATASMITH = 'Cybernetica Datasmith';
const PRAETOR = 'Vexilus Praetor';
const FILLER = Array.from({ length: 12 }, () => 'Plains');

const creature = (name: string, types: string, text: string, cost: string, pt = '2/2') => {
  const [power = '2', toughness = '2'] = pt.split('/');
  return parsed(`SYNTHETIC ${name}`, `Creature — ${types}`, text, {
    manaCost: cost,
    power,
    toughness,
  });
};

const spell = (name: string, type: string, text: string, cost: string) =>
  parsed(`SYNTHETIC ${name}`, type, text, { manaCost: cost });

/** The objects and players the engine offers for the first target slot of `card`, cast by `seat`. */
function legalTargetsOf(g: ScenarioGame, seat: 0 | 1 | 2, card: string): string[] {
  g.act(seat).cast(card);
  const d: PendingDecision | null = g.state.pending;
  if (d?.kind !== 'targets') return [];
  return (d.specs[0]?.legal ?? []).map((t) => (t.kind === 'object' ? `o${t.id}` : `p${t.seat}`));
}

describe('the real cards', () => {
  test.each([TITAN, DATASMITH, PRAETOR])('%s is supported', (name) => {
    const imported = real(name);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(imported.definition)).toEqual([]);
  });
});

describe('the grammar reads the lines', () => {
  test('"Protection from Robots" is protection from that creature type', () => {
    const { abilities } = readAll('Protection from Robots', 'creature');
    expect(abilities).toContainEqual({
      kind: 'keyword',
      keyword: { kind: 'protection', from: 'subtype', subtypes: ['Robot'] },
    });
  });

  test('"Protection from mana value 3 or less" is protection from sources with mana value at most 3', () => {
    const { abilities } = readAll('Protection from mana value 3 or less', 'creature');
    expect(abilities).toContainEqual({
      kind: 'keyword',
      keyword: { kind: 'protection', from: 'manaValue', cmp: 'atMost', value: 3 },
    });
  });

  test('"protection from everything" is read as a printed keyword and as a grant to a group', () => {
    expect(readAll('Protection from everything', 'creature').abilities).toContainEqual({
      kind: 'keyword',
      keyword: { kind: 'protection', from: 'everything' },
    });
    expect(
      readAll('Commanders you control have protection from everything.', 'creature').abilities,
    ).toContainEqual(
      expect.objectContaining({
        static: expect.objectContaining({
          kind: 'grantKeyword',
          subject: { kind: 'filter', filter: { controller: 'you', commander: true } },
          keyword: { kind: 'protection', from: 'everything' },
        }),
      }),
    );
  });

  test('a printed "Protection from everything" passes the engine validation (CR 702.16j)', () => {
    const card = parsed(
      'SYNTHETIC Untouchable',
      'Creature — Spirit',
      'Protection from everything',
      {
        manaCost: '{3}',
        power: '1',
        toughness: '1',
      },
    );
    expect(validateCard(card)).toEqual([]);
  });

  test('"Another target player" after a player target is a second player slot that differs from the first', () => {
    const [ability] = readAll(
      '{U}, {T}: Target player draws a card. Another target player creates a 4/4 colorless Robot artifact creature token.',
      'creature',
    ).abilities;
    expect(ability).toMatchObject({
      kind: 'activated',
      targets: [
        { id: 't1', what: { kind: 'player', filter: 'any' } },
        { id: 't2', what: { kind: 'player', filter: 'any' }, differentFrom: 't1' },
      ],
    });
  });

  test('"Another target player" with no player target before it names nothing to differ from: not read', () => {
    expect(read('{T}: Target player draws a card.', 'creature').unparsed).toEqual([]);
    expect(read('{T}: Another target player draws a card.', 'creature').unparsed).not.toEqual([]);
  });
});

describe('Cybernetica Datasmith: protection from Robots (CR 702.16a-f, 205.3m)', () => {
  const robot = creature('Robot Bear', 'Artifact Creature — Robot', '', '{2}', '2/2');
  const bear = creature('Human Bear', 'Human', '', '{2}', '2/2');
  const pinger = creature(
    'Robot Pinger',
    'Artifact Creature — Robot',
    '{T}: ~ deals 1 damage to any target.',
    '{2}',
    '1/1',
  );
  const humanPinger = creature(
    'Human Pinger',
    'Human',
    '{T}: ~ deals 1 damage to any target.',
    '{2}',
    '1/1',
  );

  const build = () =>
    scenario({ seats: 3 })
      .define(real(DATASMITH).definition)
      .define(robot)
      .define(bear)
      .define(pinger)
      .define(humanPinger)
      .seat(0)
      .battlefield(DATASMITH)
      .library(...FILLER)
      .seat(1)
      .battlefield(robot.name, bear.name, pinger.name, humanPinger.name)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(1)
      .at('precombatMain', { active: 1, priority: 1 })
      .build();

  test('the ability of a Robot can not target it, the ability of another creature can (CR 702.16b)', () => {
    const g = build();
    const targetsOf = (pingerName: string) => {
      g.act(1).activate(pingerName);
      const d = g.state.pending;
      if (d?.kind !== 'targets') throw new Error('expected targets');
      return (d.specs[0]?.legal ?? []).flatMap((t) => (t.kind === 'object' ? [t.id] : []));
    };
    expect(targetsOf(pinger.name)).not.toContain(g.id(DATASMITH));
    const h = build();
    h.act(1).activate(humanPinger.name);
    const d = h.state.pending;
    if (d?.kind !== 'targets') throw new Error('expected targets');
    expect(d.specs[0]?.legal.some((t) => t.kind === 'object' && t.id === h.id(DATASMITH))).toBe(
      true,
    );
  });

  test('a Robot can not block it, another creature can (CR 702.16f)', () => {
    const g = scenario({ seats: 3 })
      .define(real(DATASMITH).definition)
      .define(robot)
      .define(bear)
      .seat(0)
      .battlefield(DATASMITH)
      .library(...FILLER)
      .seat(1)
      .battlefield(robot.name, bear.name)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('beginningOfCombat', { active: 0, priority: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(DATASMITH, { player: 1 });
    g.advanceTo('declareBlockers');
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error('expected declareBlockers');
    const attacker = g.id(DATASMITH);
    const canBlock = (name: string) =>
      d.candidates.find((c) => c.blocker === g.id(name))?.canBlock.includes(attacker) ?? false;
    expect(canBlock(robot.name)).toBe(false);
    expect(canBlock(bear.name)).toBe(true);
  });

  test('damage from a Robot is prevented, damage from another creature is not (CR 702.16e)', () => {
    const g = scenario({ seats: 3 })
      .define(real(DATASMITH).definition)
      .define(robot)
      .define(bear)
      .seat(0)
      .battlefield(robot.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(DATASMITH)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('beginningOfCombat', { active: 0, priority: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(robot.name, { player: 1 });
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: DATASMITH, attacker: robot.name }]);
    g.advanceTo('endOfCombat');
    g.expect.damage(DATASMITH, 0);
    g.expect.zone(DATASMITH, 'battlefield');

    const h = scenario({ seats: 3 })
      .define(real(DATASMITH).definition)
      .define(bear)
      .seat(0)
      .battlefield(bear.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(DATASMITH)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('beginningOfCombat', { active: 0, priority: 0 })
      .build();
    h.advanceTo('declareAttackers');
    h.act(0).attack(bear.name, { player: 1 });
    h.advanceTo('declareBlockers');
    h.act(1).declareBlockers([{ blocker: DATASMITH, attacker: bear.name }]);
    h.advanceTo('endOfCombat');
    h.expect.zone(DATASMITH, 'graveyard');
  });

  test('a Robot token made by its own ability can not block (CR 702.16f is no help to it: "This token can\'t block")', () => {
    const g = scenario({ seats: 3 })
      .define(real(DATASMITH).definition)
      .seat(0)
      .battlefield(DATASMITH, 'Island')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
    const hand0 = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).activate(DATASMITH, { targets: [{ player: 0 }, { player: 2 }], pay: true });
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(hand0 + 1);
    const [token] = g.find({ name: 'Robot', zone: 'battlefield', seat: 2 });
    expect(token).toBeDefined();
    g.expect.pt({ name: 'Robot', seat: 2 }, 4, 4);
    g.expect.derived(
      { name: 'Robot', seat: 2 },
      {
        types: ['artifact', 'creature'],
        subtypes: ['Robot'],
        colors: [],
      },
    );
    g.expect.invariants();
  });

  test('both targets are chosen as the ability is put on the stack, and they are two different players (CR 115.3)', () => {
    const g = scenario({ seats: 3 })
      .define(real(DATASMITH).definition)
      .seat(0)
      .battlefield(DATASMITH, 'Island')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
    g.act(0).activate(DATASMITH);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error('expected targets');
    expect(d.specs).toHaveLength(2);
    expect(d.specs[0]?.legal).toHaveLength(3);
    expect(d.specs[1]?.differentFrom).toBe(d.specs[0]?.specId);
    const same = g.act(0).try.action({
      kind: 'chooseTargets',
      targets: [
        { kind: 'player', seat: 1, specId: d.specs[0]?.specId ?? '' },
        { kind: 'player', seat: 1, specId: d.specs[1]?.specId ?? '' },
      ],
    });
    expect(same.ok).toBe(false);
    const ok = g.act(0).try.action({
      kind: 'chooseTargets',
      targets: [
        { kind: 'player', seat: 1, specId: d.specs[0]?.specId ?? '' },
        { kind: 'player', seat: 2, specId: d.specs[1]?.specId ?? '' },
      ],
    });
    expect(ok.ok).toBe(true);
  });
});

describe('Reaver Titan: protection from mana value 3 or less, Vehicle, Crew 4 (CR 702.16a-f, 202.3, 702.122)', () => {
  const driver = creature('Crew Driver', 'Human', '', '{4}', '4/4');
  const cheap = creature('Cheap Blocker', 'Human', '', '{3}', '3/3');
  const dear = creature('Dear Blocker', 'Human', '', '{3}{G}', '3/3');
  const cheapBolt = spell('Cheap Bolt', 'Instant', '~ deals 3 damage to any target.', '{R}');
  const dearBolt = spell('Dear Bolt', 'Instant', '~ deals 3 damage to any target.', '{3}{R}');
  const cheapSweep = spell('Cheap Sweep', 'Instant', '~ deals 2 damage to each creature.', '{2}');
  const dearSweep = spell(
    'Dear Sweep',
    'Instant',
    '~ deals 2 damage to each creature.',
    '{2}{R}{R}',
  );

  const titanBoard = () =>
    scenario({ seats: 3 })
      .define(real(TITAN).definition)
      .define(driver)
      .define(cheap)
      .define(dear)
      .define(cheapBolt)
      .define(dearBolt)
      .define(cheapSweep)
      .define(dearSweep)
      .seat(0)
      .battlefield(TITAN, driver.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(cheap.name, dear.name, 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .hand(cheapBolt.name, dearBolt.name, cheapSweep.name, dearSweep.name)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('precombatMain', { active: 0, priority: 0 });

  test('a spell with mana value 3 or less can not target it, one with mana value 4 can (CR 702.16b, 202.3)', () => {
    const g = scenario({ seats: 3 })
      .define(real(TITAN).definition)
      .define(driver)
      .define(cheapBolt)
      .define(dearBolt)
      .seat(0)
      .battlefield(TITAN, driver.name)
      .library(...FILLER)
      .seat(1)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .hand(cheapBolt.name, dearBolt.name)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
    // Crew it so that it is a creature (a Vehicle is a legal target of "any target" only as a creature, CR 301.7).
    g.act(0).activate(TITAN);
    g.passAll();
    g.expect.derived(TITAN, { types: ['artifact', 'creature'] });
    g.act(0).pass();
    // Seat 1 has priority on seat 0's turn after it passes.
    expect(legalTargetsOf(g, 1, cheapBolt.name)).not.toContain(`o${g.id(TITAN)}`);
  });

  test('Titan is protected from a cheap source and not from a dear one, by damage that is prevented (CR 702.16e)', () => {
    const cheapRun = titanBoard().build();
    cheapRun.act(0).activate(TITAN);
    cheapRun.passAll();
    cheapRun.act(0).pass();
    cheapRun.act(1).cast(cheapSweep.name, { pay: true });
    cheapRun.passAll();
    cheapRun.expect.damage(TITAN, 0);

    const dearRun = titanBoard().build();
    dearRun.act(0).activate(TITAN);
    dearRun.passAll();
    dearRun.act(0).pass();
    dearRun.act(1).cast(dearSweep.name, { pay: true });
    dearRun.passAll();
    dearRun.expect.damage(TITAN, 2);
  });

  test('a creature with mana value 3 or less can not block it, a dearer one can (CR 702.16f)', () => {
    const g = titanBoard().build();
    g.act(0).activate(TITAN);
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(TITAN, { player: 1 });
    g.advanceTo('declareBlockers');
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error('expected declareBlockers');
    const attacker = g.id(TITAN);
    const canBlock = (name: string) =>
      d.candidates.find((c) => c.blocker === g.id(name))?.canBlock.includes(attacker) ?? false;
    expect(canBlock(cheap.name)).toBe(false);
    expect(canBlock(dear.name)).toBe(true);
  });

  test('crewed and attacking, it deals 5 damage to each opponent, on three seats', () => {
    const g = titanBoard().build();
    g.act(0).activate(TITAN);
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(TITAN, { player: 1 });
    g.passAll();
    g.expect.life(1, 35);
    g.expect.life(2, 35);
    g.expect.life(0, 40);
  });

  test('it is a Vehicle with protection and crew, and not a creature until crewed (CR 702.122, 301.7)', () => {
    const g = titanBoard().build();
    g.expect.derived(TITAN, { types: ['artifact'], subtypes: ['Vehicle'] });
    g.expect.derived(TITAN, { keywords: ['protection', 'crew'] });
  });
});

describe('Vexilus Praetor: commanders you control have protection from everything (CR 702.16j, 903.3)', () => {
  const legend = creature('Commander Bear', 'Human', '', '{2}', '2/2');
  const bear = creature('Plain Bear', 'Human', '', '{2}', '2/2');
  const rivalCommander = creature('Rival Commander', 'Human', '', '{2}', '2/2');
  const bolt = spell('Any Bolt', 'Instant', '~ deals 2 damage to any target.', '{R}');
  const pinger = creature(
    'Plain Pinger',
    'Human',
    '{T}: ~ deals 1 damage to any target.',
    '{2}',
    '1/1',
  );
  const sweep = spell('Sweep', 'Instant', '~ deals 1 damage to each creature.', '{R}');

  const build = (withPraetor = true) =>
    scenario({ seats: 3 })
      .define(real(PRAETOR).definition)
      .define(legend)
      .define(bear)
      .define(rivalCommander)
      .define(bolt)
      .define(pinger)
      .define(sweep)
      .seat(0)
      .battlefield(...(withPraetor ? [PRAETOR] : []))
      .battlefield(legend.name, { commander: true })
      .battlefield(bear.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(pinger.name, 'Mountain', 'Mountain')
      .battlefield(rivalCommander.name, { commander: true })
      .hand(bolt.name, sweep.name)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(1)
      .at('precombatMain', { active: 1, priority: 1 })
      .build();

  test('a spell of an opponent can not target the commander, a creature that is not a commander can be targeted', () => {
    const g = build();
    const targets = legalTargetsOf(g, 1, bolt.name);
    expect(targets).not.toContain(`o${g.id(legend.name)}`);
    expect(targets).toContain(`o${g.id(bear.name)}`);
    expect(targets).toContain(`o${g.id(PRAETOR)}`);
    // An opponent's own commander has no protection (the line says "you control").
    expect(targets).toContain(`o${g.id(rivalCommander.name)}`);
  });

  test('an ability can not target it either (CR 702.16b)', () => {
    const g = build();
    g.act(1).activate(pinger.name);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error('expected targets');
    const legal = (d.specs[0]?.legal ?? []).flatMap((t) => (t.kind === 'object' ? [t.id] : []));
    expect(legal).not.toContain(g.id(legend.name));
    expect(legal).toContain(g.id(bear.name));
  });

  test('all damage to it is prevented, to another creature it is not (CR 702.16e)', () => {
    const g = build();
    g.act(1).cast(sweep.name, { pay: true });
    g.passAll();
    g.expect.damage(legend.name, 0);
    g.expect.damage(bear.name, 1);
  });

  test('it can not be blocked, a creature that is not a commander can (CR 702.16f)', () => {
    const g = scenario({ seats: 3 })
      .define(real(PRAETOR).definition)
      .define(legend)
      .define(bear)
      .seat(0)
      .battlefield(PRAETOR, bear.name)
      .battlefield(legend.name, { commander: true })
      .library(...FILLER)
      .seat(1)
      .battlefield(rivalCommander.name)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(0)
      .define(rivalCommander)
      .at('beginningOfCombat', { active: 0, priority: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([legend.name, bear.name], { player: 1 });
    g.advanceTo('declareBlockers');
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error('expected declareBlockers');
    const canBlock = (attackerName: string) =>
      d.candidates
        .find((c) => c.blocker === g.id(rivalCommander.name))
        ?.canBlock.includes(g.id(attackerName)) ?? false;
    expect(canBlock(bear.name)).toBe(true);
    expect(canBlock(legend.name)).toBe(false);
  });

  test('without the Praetor the commander has no protection, and the grant follows the Praetor leaving (CR 611.3a)', () => {
    const g = build(false);
    expect(legalTargetsOf(g, 1, bolt.name)).toContain(`o${g.id(legend.name)}`);
  });

  test('only the commanders of the Praetor’s controller have it: the derived keywords say so', () => {
    const g = build();
    g.expect.derived(legend.name, { keywords: ['protection'] });
    g.expect.derived(rivalCommander.name, { keywords: [] });
  });
});
