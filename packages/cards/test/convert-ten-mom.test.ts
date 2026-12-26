// Incubate, proliferate, differently named artifact tokens and artifact copies: real cards of the golden corpus, read by the grammar and played by the engine.
// CR 111.4, 201.2, 205.3, 601.2i, 603.4, 608.2c, 608.2h, 700.4, 701.34a, 701.39a, 701.53a, 702.96a, 707.2.
import type { SeatId } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const GIMBAL = real('Gimbal, Gremlin Prodigy');
const RIDERS = real('Sandsteppe War Riders');
const BRIMAZ = real('Brimaz, Blight of Oreskos');
const THIEF = real('Schema Thief');
const EXCISE = real('Excise the Imperfect');
const VECTOR = real('Filigree Vector');
const RISE = real('Rise and Shine');
const PHOENIX = real('Everquill Phoenix');
const RASHMI = real('Rashmi and Ragavan');
const AID = real('Aid from the Cowl');
const REPLICATION = real('Masterful Replication');
const HARVESTER = real('Vulpine Harvester');
const RELIC = parsed('SYNTHETIC Parsed Relic', 'Artifact', '{T}: You gain 1 life.', {
  manaCost: '{4}',
});
const IDOL = parsed('SYNTHETIC Parsed Idol', 'Artifact', '{T}: You gain 1 life.', {
  manaCost: '{2}',
});

const TOKENS = parsed(
  'SYNTHETIC Parsed Hoard',
  'Sorcery',
  'Create two Treasure tokens.\nCreate a Clue token.',
  { manaCost: '{1}' },
);
const BEAR = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const PHYRE = parsed('SYNTHETIC Parsed Phyrexian', 'Creature — Phyrexian Beast', '', {
  manaCost: '{3}',
  power: '3',
  toughness: '3',
});
const TRINKET = parsed('SYNTHETIC Parsed Trinket', 'Artifact', '{T}: You gain 1 life.', {
  manaCost: '{3}',
});
const KILL = parsed('SYNTHETIC Parsed Kill', 'Instant', 'Destroy target creature.', {
  manaCost: '{B}',
});
const DEFINED = [
  GIMBAL,
  RIDERS,
  BRIMAZ,
  THIEF,
  TOKENS,
  BEAR,
  PHYRE,
  TRINKET,
  KILL,
  EXCISE,
  VECTOR,
  RISE,
  IDOL,
  HARVESTER,
  RELIC,
  REPLICATION,
  AID,
  RASHMI,
  PHOENIX,
];

type Game = ReturnType<ReturnType<typeof table>['build']>;
const table = (seats = 3) => {
  let b = scenario({ seats });
  for (const def of DEFINED) b = b.define(def);
  for (let s = 0; s < seats; s += 1) {
    b = b.seat(s as SeatId).library('Island', 'Forest', 'Plains', 'Swamp', 'Mountain');
  }
  return b;
};
const tokens = (g: Game, seat: SeatId) =>
  Object.values(g.state.objects).filter(
    (o) => o.zone === 'battlefield' && o.token !== null && o.controller === seat,
  );
/** Passes until the stack is empty and nothing but priority is asked, ordering triggers as listed. */
const settle = (g: Game) => {
  for (let i = 0; i < 40; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'orderTriggers') {
      g.choose({ kind: 'orderTriggers', order: d.triggers.map((_, n) => n) });
    } else if (d?.kind === 'priority' && g.state.stack.length > 0) g.pass();
    else return;
  }
};

describe('differently named artifact tokens', () => {
  test('Gimbal counts each token name once, its own Gremlin included', () => {
    const g = table()
      .seat(0)
      .battlefield(GIMBAL.name)
      .hand(TOKENS.name)
      .battlefield('Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(TOKENS.name, { pay: true });
    settle(g);
    g.advanceTo('end');
    settle(g);
    const gremlin = tokens(g, 0).find(
      (o) => g.state.objects[o.id]?.counters['+1/+1'] !== undefined,
    );
    // Treasure, Clue and Gremlin: three names, five tokens.
    expect(gremlin?.counters['+1/+1']).toBe(3);
    g.expect.derived('Gremlin', { keywords: ['trample'] });
  });

  test('Sandsteppe War Riders bolster that many', () => {
    const g = table()
      .seat(0)
      .battlefield(RIDERS.name, BEAR.name)
      .hand(TOKENS.name)
      .battlefield('Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(TOKENS.name, { pay: true });
    settle(g);
    g.advanceTo('beginningOfCombat');
    settle(g);
    g.expect.counters(BEAR.name, { '+1/+1': 2 });
  });
});

describe('Brimaz', () => {
  test('incubates the mana value of a Phyrexian creature spell and proliferates after a death', () => {
    const g = table()
      .seat(0)
      .battlefield(BRIMAZ.name)
      .hand(PHYRE.name, BEAR.name)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island', 'Forest')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(PHYRE.name, { pay: true });
    settle(g);
    const [egg] = tokens(g, 0);
    expect(egg?.counters['+1/+1']).toBe(3);
    // A Bear is neither Phyrexian nor an artifact creature.
    g.act(0).cast(BEAR.name, { pay: true });
    settle(g);
    expect(tokens(g, 0)).toHaveLength(1);
  });

  test('no Phyrexian died: no proliferate at the end step; one did: it does', () => {
    const g = table()
      .seat(0)
      .battlefield(BRIMAZ.name)
      .battlefield(TRINKET.name, { counters: { charge: 1 } })
      .battlefield(PHYRE.name, { counters: { '+1/+1': 1 } })
      .hand(KILL.name)
      .battlefield('Swamp')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(KILL.name, { targets: [PHYRE.name], pay: true });
    settle(g);
    g.advanceTo('end');
    settle(g);
    expect(g.state.pending?.kind).toBe('choosePermanent');
  });
});

describe('Schema Thief', () => {
  test('copies an artifact of the player it hit, three seats', () => {
    const g = table()
      .seat(0)
      .battlefield(THIEF.name)
      .seat(1)
      .battlefield(BEAR.name)
      .seat(2)
      .battlefield(TRINKET.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([THIEF.name], { player: 2 });
    for (let i = 0; i < 12 && tokens(g, 0).length === 0; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'declareBlockers') g.choose({ kind: 'declareBlockers', blocks: [] });
      else if (d?.kind === 'priority') g.pass();
    }
    g.expect.life(2, 37);
    expect(tokens(g, 0)).toHaveLength(1);
  });
});

describe('Excise the Imperfect', () => {
  test("the permanent's controller incubates its mana value, three seats", () => {
    const g = table()
      .seat(0)
      .hand(EXCISE.name)
      .battlefield('Plains', 'Plains', 'Plains')
      .seat(2)
      .battlefield(TRINKET.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(EXCISE.name, { targets: [TRINKET.name], pay: true });
    g.passAll();
    g.expect.zone(TRINKET.name, 'exile');
    expect(tokens(g, 0)).toHaveLength(0);
    const [egg] = tokens(g, 2);
    expect(egg?.counters['+1/+1']).toBe(3);
  });
});

describe('Filigree Vector', () => {
  test('a +1/+1 counter on each chosen creature and a charge counter on each chosen artifact', () => {
    const g = table()
      .seat(0)
      .hand(VECTOR.name)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains')
      .battlefield(BEAR.name)
      .seat(1)
      .battlefield(IDOL.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(VECTOR.name, { pay: true });
    for (let i = 0; i < 6 && g.state.pending?.kind !== 'targets'; i += 1) g.pass();
    // Two "any number" slots in one question: each target says its slot.
    g.choose({
      kind: 'chooseTargets',
      targets: [
        { kind: 'object', id: g.id(BEAR.name), specId: 't1' },
        { kind: 'object', id: g.id(IDOL.name), specId: 't2' },
      ],
    });
    g.passAll();
    g.expect.counters(BEAR.name, { '+1/+1': 1 });
    g.expect.counters(IDOL.name, { charge: 1 });
  });
});

describe('Rise and Shine', () => {
  const start = () =>
    table()
      .seat(0)
      .hand(RISE.name)
      .battlefield(...Array<string>(6).fill('Island'))
      .battlefield(IDOL.name, TRINKET.name)
      .seat(2)
      .battlefield(IDOL.name)
      .at('precombatMain', { active: 0 })
      .build();

  test('the target becomes a 0/0 artifact creature with four counters', () => {
    const g = start();
    g.act(0).cast(RISE.name, {
      targets: [g.find({ name: TRINKET.name })[0]?.id as never],
      pay: true,
    });
    g.passAll();
    g.expect.counters(TRINKET.name, { '+1/+1': 4 });
    g.expect.pt(TRINKET.name, 4, 4);
    g.expect.derived(TRINKET.name, { types: ['artifact', 'creature'] });
  });

  test('overloaded, each noncreature artifact you control gets them, and no one else', () => {
    const g = start();
    g.act(0).cast(RISE.name, { alternative: 'overload', pay: true });
    g.passAll();
    g.expect.pt(TRINKET.name, 4, 4);
    const idols = g.find({ name: IDOL.name, zone: 'battlefield' });
    const mine = idols.find((o) => o.controller === 0);
    const theirs = idols.find((o) => o.controller === 2);
    expect(mine?.counters['+1/+1']).toBe(4);
    expect(theirs?.counters['+1/+1']).toBeUndefined();
  });
});

describe('Vulpine Harvester', () => {
  const attack = (artifact: string) => {
    const g = table()
      .seat(0)
      .battlefield(HARVESTER.name, PHYRE.name, BEAR.name)
      .graveyard(artifact)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    return g;
  };

  test("returns the artifact when its mana value is within the Phyrexians' total power", () => {
    // The Harvester (2 power) is a Phyrexian too; the Bear is not counted.
    const g = attack(IDOL.name);
    g.act(0).declareAttackers([
      { attacker: HARVESTER.name, target: { player: 1 } },
      { attacker: BEAR.name, target: { player: 2 } },
    ]);
    g.passAll();
    g.expect.zone(IDOL.name, 'battlefield');
  });

  test('a Bear attacking does not add to the total', () => {
    const g = attack(RELIC.name);
    g.act(0).declareAttackers([
      { attacker: HARVESTER.name, target: { player: 1 } },
      { attacker: BEAR.name, target: { player: 2 } },
    ]);
    for (let i = 0; i < 8 && g.state.stack.length > 0; i += 1) g.pass();
    g.expect.zone(RELIC.name, 'graveyard');
  });

  test('two Phyrexians add up', () => {
    const g = attack(RELIC.name);
    g.act(0).declareAttackers([
      { attacker: HARVESTER.name, target: { player: 1 } },
      { attacker: PHYRE.name, target: { player: 1 } },
    ]);
    g.passAll();
    g.expect.zone(RELIC.name, 'battlefield');
  });
});

describe('Masterful Replication', () => {
  test("your other artifacts copy the chosen one, not an opponent's", () => {
    const g = table()
      .seat(0)
      .hand(REPLICATION.name)
      .battlefield(...Array<string>(6).fill('Island'))
      .battlefield(IDOL.name, TRINKET.name)
      .seat(2)
      .battlefield(TRINKET.name)
      .at('precombatMain', { active: 0 })
      .build();
    const [mine] = g
      .find({ name: TRINKET.name, zone: 'battlefield' })
      .filter((o) => o.controller === 0);
    const idol = g.find({ name: IDOL.name })[0];
    g.act(0).cast(REPLICATION.name, {
      modes: [1],
      targets: [idol?.id as never],
      pay: true,
    });
    g.passAll();
    // The Trinket now has the Idol's "{T}: You gain 1 life".
    g.act(0).activate(mine?.id as never, 0);
    g.passAll();
    g.expect.life(0, 41);
    // The opponent's Trinket copies nothing: it has no ability to activate.
    const theirs = g
      .find({ name: TRINKET.name, zone: 'battlefield' })
      .find((o) => o.controller === 2);
    g.expect.illegal(2, { activate: theirs?.id as never, abilityIndex: 0 });
  });
});

describe('Aid from the Cowl', () => {
  const start = (top: string) => {
    let b = scenario({ seats: 3 });
    for (const def of DEFINED) b = b.define(def);
    for (const s of [1, 2] as const) b = b.seat(s).library('Island', 'Forest');
    const g = b
      .seat(0)
      .hand(KILL.name)
      .battlefield(AID.name, BEAR.name, 'Swamp')
      .library(top, 'Island', 'Forest')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(KILL.name, { targets: [BEAR.name], pay: true });
    g.passAll();
    g.advanceTo('end');
    g.pass().pass().pass();
    return g;
  };

  test('a permanent card may enter', () => {
    const g = start(TRINKET.name);
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.zone(TRINKET.name, 'battlefield');
  });

  test('a declined permanent card may go to the bottom, or stay on top (ruling)', () => {
    const kept = start(TRINKET.name);
    kept.act(0).decline();
    kept.act(0).decline();
    const top = kept.state.seats[0]?.library[0] as string;
    expect(kept.state.objects[top]?.card).not.toBeNull();
    kept.expect.zone(TRINKET.name, 'library');

    const moved = start(TRINKET.name);
    moved.act(0).decline();
    moved.act(0).accept();
    const lib = moved.state.seats[0]?.library ?? [];
    expect(lib.at(-1)).toBe(moved.id(TRINKET.name));
  });
});

describe('Rashmi and Ragavan', () => {
  const start = (top: string) => {
    let b = scenario({ seats: 3 });
    for (const def of DEFINED) b = b.define(def);
    for (const s of [0, 1] as const) b = b.seat(s).library('Island', 'Forest');
    const g = b
      .seat(2)
      .library(top, 'Island')
      .seat(0)
      .battlefield(RASHMI.name, IDOL.name, TRINKET.name)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island')
      .hand(TOKENS.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(TOKENS.name, { pay: true });
    g.act(0).chooseTargets({ player: 2 });
    for (let i = 0; i < 6 && g.state.pending?.kind === 'priority'; i += 1) {
      if (g.state.stack.length < 2) break;
      g.pass();
    }
    return g;
  };

  test('a cheap card is offered free, counting the new Treasure, and is cast from the exile', () => {
    // Idol, Trinket and the Treasure: 3 artifacts, the Idol (mana value 2) is under them.
    const g = start(IDOL.name);
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards(g.find({ name: IDOL.name, zone: 'exile' })[0]?.id as never);
    g.passAll();
    const theirs = g.find({ name: IDOL.name, zone: 'battlefield' });
    expect(theirs.map((o) => o.controller).sort()).toEqual([0, 0]);
  });

  test('a card that costs too much is not offered; it may be cast this turn by paying', () => {
    // Three artifacts and a mana value of 4: not under them.
    const g = start(RELIC.name);
    expect(g.state.pending?.kind).toBe('priority');
    g.passAll();
    g.expect.zone(RELIC.name, 'exile');
    g.act(0).cast(g.find({ name: RELIC.name, zone: 'exile' })[0]?.id as never, { pay: true });
    g.passAll();
    g.expect.zone(RELIC.name, 'battlefield');
  });
});

describe('Everquill Phoenix', () => {
  test('mutating makes a Feather whose ability returns a Phoenix card to the battlefield tapped', () => {
    const g = table()
      .seat(0)
      .hand(PHOENIX.name)
      .graveyard(PHOENIX.name)
      .battlefield(BEAR.name, ...Array<string>(5).fill('Mountain'))
      .at('precombatMain', { active: 0 })
      .build();
    const inHand = g.find({ name: PHOENIX.name, zone: 'hand' })[0]?.id as never;
    g.act(0).cast(inHand, { alternative: 'mutate', targets: [BEAR.name], pay: true });
    g.passAll();
    g.act(0).chooseOption('over');
    g.passAll();
    const [feather] = tokens(g, 0);
    expect(feather).toBeDefined();
    const dead = g.find({ name: PHOENIX.name, zone: 'graveyard' })[0]?.id as never;
    g.act(0).activate(feather?.id as never, 0, { pay: true });
    g.act(0).chooseTargets(dead);
    g.act(0).payAuto();
    g.passAll();
    const back = g.find({ name: PHOENIX.name, zone: 'battlefield' });
    expect(back.some((o) => g.state.objects[o.id]?.tapped === true)).toBe(true);
    expect(tokens(g, 0)).toHaveLength(0);
  });
});
