// "Transforms into" triggers and the delayed transform (CR 701.27, 603.7, 603.2): read by the grammar and run by the engine. Every card here is SYNTHETIC: its only text is a real line of
// a double-faced card (the names replaced), run through `applyAction` with the scenario DSL, for two and three seats.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard, syntheticFace } from './convert-helpers';

function dfc(
  front: { name: string; typeLine: string; text: string; manaCost?: string; pt?: [string, string] },
  back: { name: string; typeLine: string; text: string; pt?: [string, string] },
) {
  const face = (f: typeof front | typeof back) =>
    syntheticFace({
      name: f.name,
      typeLine: f.typeLine,
      oracleText: f.text.replaceAll('~', f.name),
      ...('manaCost' in f && f.manaCost !== undefined ? { manaCost: f.manaCost } : {}),
      ...(f.pt === undefined ? {} : { power: f.pt[0], toughness: f.pt[1] }),
    });
  const imported = importCard(
    syntheticCard(
      {},
      {
        name: `${front.name} // ${back.name}`,
        layout: 'transform',
        faces: [face(front), face(back)],
      },
    ),
    undefined,
    NO_OVERRIDES,
  );
  expect(imported.support.unparsed).toEqual([]);
  expect(imported.support.status).toBe('supported');
  return imported.definition;
}

function plain(name: string, typeLine: string, text: string, pt?: [string, string]) {
  const imported = importCard(
    syntheticCard({
      name,
      typeLine,
      oracleText: text,
      manaCost: '{R}',
      ...(pt === undefined ? {} : { power: pt[0], toughness: pt[1] }),
    }),
    undefined,
    NO_OVERRIDES,
  );
  expect(imported.support.status).toBe('supported');
  return imported.definition;
}

const LIB = Array.from({ length: 12 }, () => 'Mountain');

describe('"When ~ transforms into ~, it deals 3 damage to each other creature and each opponent." with a delayed transform (CR 701.27, 603.7)', () => {
  const warden = dfc(
    {
      name: 'SYNTHETIC Dawn Warden',
      typeLine: 'Legendary Creature — Angel',
      text: 'When a non-Angel creature you control dies, transform ~ at the beginning of the next upkeep.',
      manaCost: '{W}',
      pt: ['4', '4'],
    },
    {
      name: 'SYNTHETIC Dusk Warden',
      typeLine: 'Legendary Creature — Angel',
      text: 'When ~ transforms into ~, it deals 3 damage to each other creature and each opponent.',
      pt: ['6', '5'],
    },
  );
  const fodder = plain('SYNTHETIC Parsed Fodder', 'Creature — Human', '', ['1', '1']);
  const angel = plain('SYNTHETIC Parsed Cherub', 'Creature — Angel', '', ['1', '1']);
  const bear = plain('SYNTHETIC Parsed Bear', 'Creature — Bear', '', ['2', '2']);
  const bolt = plain('SYNTHETIC Parsed Bolt', 'Instant', '~ deals 5 damage to target creature.');
  // The Instant needs its mana cost and type, which `plain` gives as {R}.

  const build = (
    seats: 2 | 3,
    victims: readonly (readonly [string, string])[] = [[fodder.name, 'v1']],
  ) => {
    const b = scenario({ seats })
      .define(warden)
      .define(fodder)
      .define(angel)
      .define(bear)
      .define(bolt);
    for (let seat = 0; seat < seats; seat += 1)
      b.seat(seat)
        .library(...LIB)
        .life(20);
    b.seat(0).battlefield(warden.name, { label: 'warden' });
    for (const [name, label] of victims) b.seat(0).battlefield(name, { label });
    b.seat(0).battlefield('Mountain', 'Mountain').hand(bolt.name, bolt.name);
    b.seat(1).battlefield(bear.name, { label: 'bear1' });
    if (seats === 3) b.seat(2).battlefield(bear.name, { label: 'bear2' });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('lowers to a delayed transform and a transforms trigger', () => {
    expect(warden.faces[0]?.abilities).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'dies' },
        effect: {
          kind: 'delayedTrigger',
          at: { step: 'upkeep', whose: 'each' },
          effect: { kind: 'transform', objects: { kind: 'this' } },
        },
      },
    ]);
    expect(warden.faces[1]?.abilities).toMatchObject([
      { kind: 'triggered', trigger: { kind: 'transforms', what: { kind: 'this' } } },
    ]);
  });

  test('a non-Angel creature dying transforms it at the next upkeep, and the new face hurts each other creature and each opponent (3 seats)', () => {
    const g = build(3);
    g.act(0).cast(`${bolt.name}[0]`, { targets: ['v1'], pay: true });
    g.passAll();
    g.expect.zone(fodder.name, 'graveyard');
    // The creature died: a delayed trigger waits for the next upkeep; nothing has transformed yet.
    expect(g.object('warden').face).toBe(0);
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    expect(g.object('warden').face).toBe(1);
    g.expect.zone(bear.name, 'graveyard', { seat: 1 });
    g.expect.zone(bear.name, 'graveyard', { seat: 2 });
    g.expect.zone(warden.name, 'battlefield', { seat: 0 });
    g.expect.life(0, 20);
    g.expect.life(1, 17);
    g.expect.life(2, 17);
    g.expect.invariants();
  });

  test('two creatures dying before the upkeep transform it once, not back (CR 701.27f)', () => {
    const g = build(2, [
      [fodder.name, 'v1'],
      [fodder.name, 'v2'],
    ]);
    g.act(0).cast(`${bolt.name}[0]`, { targets: ['v1'], pay: true });
    g.passAll();
    g.act(0).cast(`${bolt.name}[0]`, { targets: ['v2'], pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    expect(g.object('warden').face).toBe(1);
    g.expect.life(1, 17);
    g.expect.invariants();
  });

  test('an Angel dying does not set the transform up', () => {
    const g = build(2, [[angel.name, 'v1']]);
    g.act(0).cast(`${bolt.name}[0]`, { targets: ['v1'], pay: true });
    g.passAll();
    g.expect.zone(angel.name, 'graveyard');
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    expect(g.object('warden').face).toBe(0);
    g.expect.life(1, 20);
  });
});

describe('"When ~ transforms into ~, target opponent sacrifices three creatures of their choice." (CR 701.27, 701.21a)', () => {
  const pariah = dfc(
    {
      name: 'SYNTHETIC Dark Pariah',
      typeLine: 'Creature — Vampire Horror',
      text: 'Sacrifice three other creatures: Transform this creature.',
      manaCost: '{B}',
      pt: ['3', '3'],
    },
    {
      name: 'SYNTHETIC Dark Abolisher',
      typeLine: 'Creature — Eldrazi Vampire',
      text: 'When ~ transforms into ~, target opponent sacrifices three creatures of their choice.',
      pt: ['6', '5'],
    },
  );
  const bear = plain('SYNTHETIC Parsed Bear', 'Creature — Bear', '', ['2', '2']);
  const pawn = plain('SYNTHETIC Parsed Pawn', 'Creature — Human', '', ['1', '1']);

  const build = (seats: 2 | 3) => {
    const b = scenario({ seats }).define(pariah).define(bear).define(pawn);
    for (let seat = 0; seat < seats; seat += 1)
      b.seat(seat)
        .library(...LIB)
        .life(20);
    b.seat(0)
      .battlefield(pariah.name, { label: 'pariah' })
      .battlefield(pawn.name, { label: 'p1' })
      .battlefield(pawn.name, { label: 'p2' })
      .battlefield(pawn.name, { label: 'p3' });
    b.seat(1)
      .battlefield(bear.name, { label: 'a1' })
      .battlefield(bear.name, { label: 'a2' })
      .battlefield(bear.name, { label: 'a3' })
      .battlefield(bear.name, { label: 'a4' });
    if (seats === 3) {
      b.seat(2)
        .battlefield(bear.name, { label: 'b1' })
        .battlefield(bear.name, { label: 'b2' })
        .battlefield(bear.name, { label: 'b3' })
        .battlefield(bear.name, { label: 'b4' });
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('lowers to a transforms trigger that makes the targeted opponent sacrifice three', () => {
    expect(pariah.faces[1]?.abilities).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'transforms', what: { kind: 'this' } },
        targets: [{ what: { kind: 'player', filter: 'opponent' } }],
        effect: { kind: 'sacrifice', objects: { kind: 'choose', count: 3 } },
      },
    ]);
  });

  test('only the targeted opponent sacrifices three creatures of their choice; the other opponent keeps everything (3 seats)', () => {
    const g = build(3);
    g.act(0).activate(pariah.name); // the three other creatures are the only ones to sacrifice
    g.passAll();
    expect(g.object('pariah').face).toBe(1);
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.act(2).choosePermanents('b1', 'b2', 'b3');
    g.passAll();
    expect(g.find({ name: bear.name, seat: 2, zone: 'battlefield' })).toHaveLength(1);
    expect(g.find({ name: bear.name, seat: 2, zone: 'graveyard' })).toHaveLength(3);
    expect(g.find({ name: bear.name, seat: 1, zone: 'battlefield' })).toHaveLength(4);
    g.expect.invariants();
  });

  test('with one opponent the only legal target is chosen, and that opponent sacrifices', () => {
    const g = build(2);
    g.act(0).activate(pariah.name);
    g.passAll();
    g.act(1).choosePermanents('a1', 'a2', 'a3');
    g.passAll();
    expect(g.find({ name: bear.name, seat: 1, zone: 'battlefield' })).toHaveLength(1);
    g.expect.invariants();
  });
});

describe('"When equipped creature deals combat damage to a player, unattach ~, then transform it." (CR 701.3d, 701.27)', () => {
  const blade = dfc(
    {
      name: 'SYNTHETIC Binding Blade',
      typeLine: 'Legendary Artifact — Equipment',
      text: 'Equipped creature gets +1/+0.\nWhen equipped creature deals combat damage to a player, unattach ~, then transform it.\nEquip {1}',
      manaCost: '{7}',
    },
    {
      name: 'SYNTHETIC Unbound Demon',
      typeLine: 'Legendary Creature — Demon',
      text: 'Flying',
      pt: ['13', '13'],
    },
  );
  const bear = plain('SYNTHETIC Parsed Bear', 'Creature — Bear', '', ['2', '2']);
  const wall = plain('SYNTHETIC Parsed Wall', 'Creature — Wall', '', ['0', '9']);

  const attack = (seats: 2 | 3) => {
    const b = scenario({ seats }).define(blade).define(bear);
    for (let seat = 0; seat < seats; seat += 1)
      b.seat(seat)
        .library(...LIB)
        .life(20);
    b.seat(0)
      .battlefield(bear.name, { label: 'carrier' })
      .battlefield(blade.name, { label: 'blade', attachedTo: 'carrier' });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('carrier', { player: 1 });
    g.advanceTo('combatDamage');
    g.passAll();
    return g;
  };

  test('lowers to unattach ~ then transform ~, never the creature', () => {
    expect(blade.faces[0]?.abilities).toMatchObject([
      { kind: 'static' },
      {
        kind: 'triggered',
        trigger: { kind: 'dealsCombatDamage', what: { kind: 'attached' }, to: 'player' },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'unattach', object: { kind: 'this' } },
            { kind: 'transform', objects: { kind: 'this' } },
          ],
        },
      },
      { kind: 'keyword' },
    ]);
  });

  test.each([2, 3] as const)(
    'unattaches and turns over when the creature hits a player (%i seats)',
    (seats) => {
      const g = attack(seats);
      expect(g.object('blade').face).toBe(1);
      g.expect.attached('blade', null);
      expect(g.object('carrier').face).toBe(0);
      g.expect.zone(bear.name, 'battlefield', { seat: 0 });
      g.expect.life(1, 17); // 2 power and the +1/+0 while equipped
      g.expect.invariants();
    },
  );

  test('a blocked creature deals no combat damage to a player: nothing happens', () => {
    const b = scenario().define(blade).define(bear).define(wall);
    b.seat(0)
      .library(...LIB)
      .battlefield(bear.name, { label: 'carrier' })
      .battlefield(blade.name, { label: 'blade', attachedTo: 'carrier' });
    b.seat(1)
      .library(...LIB)
      .battlefield(wall.name, { label: 'wall' });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('carrier');
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: 'wall', attacker: 'carrier' }]);
    g.advanceTo('combatDamage');
    g.passAll();
    expect(g.object('blade').face).toBe(0);
    g.expect.attached('blade', 'carrier');
  });
});
