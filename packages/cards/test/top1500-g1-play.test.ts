// The last cards of the top 1,500, group 1: their REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with no override and are played through applyAction.
// Pins: CR 603.2d (an ability triggers an additional time), 603.10a (look back), 700.4 (dies), 105.2c (colorless), 301.5 (equipped), 603.6a (entering).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { checkInvariants, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const CLAMP = real('Skullclamp');
const TEYSA = real('Teysa Karlov');
const ECHOES = real('Echoes of Eternity');
const CLOUD = real('Cloud, Midgar Mercenary');
// SYNTHETIC: a colorless creature with a cast trigger.
const HERALD = importCard(
  syntheticCard({
    name: 'SYNTHETIC Void Herald',
    manaCost: '{2}',
    typeLine: 'Creature — Eldrazi',
    oracleText: 'When you cast this spell, draw four cards.',
    power: '1',
    toughness: '1',
  }),
  undefined,
  NO_OVERRIDES,
).definition;

const CARDS = [CLAMP, TEYSA, ECHOES, CLOUD, HERALD];
const LIBRARY = Array.from({ length: 20 }, () => 'Plains');

function table(configure: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>) {
  let s = scenario({ seats: 3 });
  for (const card of CARDS) s = s.define(card);
  return configure(
    s
      .seat(0)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY),
  )
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

/** Answers ordering prompts and passes until nothing is on the stack. */
function settle(g: ScenarioGame): void {
  for (let i = 0; i < 60; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'orderTriggers') g.act(d.seat).orderTriggers(...d.triggers.map((_, n) => n));
    else if (d?.kind === 'priority' && g.state.stack.length > 0) g.passAll();
    else return;
  }
}

const hand = (g: ScenarioGame): number => g.state.seats[0]?.hand.length ?? -1;

test('the cards are valid', () => {
  for (const card of CARDS) expect(validateCard(card)).toEqual([]);
});

describe('Teysa Karlov: a creature dying causes triggers again', () => {
  test.each([
    [true, 4],
    [false, 2],
  ])('with Teysa %s: Skullclamp draws %i cards', (teysa, cards) => {
    const g = table((b) => {
      const s = b
        .seat(0)
        .hand('Lightning Bolt')
        .battlefield('Mountain')
        .battlefield('Grizzly Bears', { label: 'lion' })
        .battlefield(CLAMP.name, { label: 'clamp', attachedTo: 'lion' });
      return teysa ? s.battlefield(TEYSA.name) : s;
    });
    g.act(0).cast('Lightning Bolt', { targets: ['lion'], pay: true });
    settle(g);
    expect(hand(g)).toBe(cards);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test("an opponent's creature dying counts too", () => {
    const g = table((b) =>
      b
        .seat(0)
        .hand('Lightning Bolt')
        .battlefield('Mountain', TEYSA.name)
        .seat(1)
        .battlefield('Grizzly Bears', { label: 'lion' })
        .battlefield(CLAMP.name, { attachedTo: 'lion' }),
    );
    g.act(0).cast('Lightning Bolt', { targets: ['lion'], pay: true });
    settle(g);
    // Only the triggers of Teysa's controller's permanents are doubled: the Clamp is the opponent's.
    expect(g.state.seats[1]?.hand.length).toBe(2);
  });
});

describe('Echoes of Eternity', () => {
  test("a colorless spell's own cast trigger happens twice", () => {
    const g = table((b) =>
      b.seat(0).hand(HERALD.name).battlefield(ECHOES.name).battlefield('Sol Ring'),
    );
    g.act(0).cast(HERALD.name, { pay: true });
    settle(g);
    expect(hand(g)).toBe(8);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('without it, once', () => {
    const g = table((b) => b.seat(0).hand(HERALD.name).battlefield('Sol Ring'));
    g.act(0).cast(HERALD.name, { pay: true });
    settle(g);
    expect(hand(g)).toBe(4);
  });

  test('the triggers of a colorless permanent happen twice too', () => {
    const g = table((b) =>
      b
        .seat(0)
        .hand('Lightning Bolt')
        .battlefield('Mountain', ECHOES.name)
        .battlefield('Grizzly Bears', { label: 'lion' })
        .battlefield(CLAMP.name, { attachedTo: 'lion' }),
    );
    g.act(0).cast('Lightning Bolt', { targets: ['lion'], pay: true });
    settle(g);
    expect(hand(g)).toBe(4);
  });
});

describe('Cloud, Midgar Mercenary', () => {
  const run = (onCloud: boolean) => {
    const g = table((b) =>
      b
        .seat(0)
        .hand('Lightning Bolt')
        .battlefield('Mountain')
        .battlefield(CLOUD.name, { label: 'cloud' })
        .battlefield('Grizzly Bears', { label: 'lion' })
        .battlefield(CLAMP.name, { attachedTo: onCloud ? 'cloud' : 'lion' }),
    );
    g.act(0).cast('Lightning Bolt', { targets: [onCloud ? 'cloud' : 'lion'], pay: true });
    settle(g);
    return g;
  };

  test("Cloud dying equipped: its Equipment's trigger happens twice", () => {
    expect(hand(run(true))).toBe(4);
  });

  test('not equipped: once', () => {
    expect(hand(run(false))).toBe(2);
  });
});

// Counters. The spells are SYNTHETIC.
const synthetic = (
  name: string,
  typeLine: string,
  oracleText: string,
  extra = {},
): CardDefinition => {
  const imported = importCard(
    syntheticCard({ name, manaCost: '{0}', typeLine, oracleText, ...extra }),
    undefined,
    NO_OVERRIDES,
  );
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
};

describe('Vorinclex and Lae’zel change the counters put on', () => {
  const VORINCLEX = real('Vorinclex, Monstrous Raider');
  const LAEZEL = real("Lae'zel, Vlaakith's Champion");
  const PUT = synthetic(
    'SYNTHETIC Three Marks',
    'Sorcery',
    'Put three +1/+1 counters on target creature.',
  );
  const ONE = synthetic('SYNTHETIC One Mark', 'Sorcery', 'Put a +1/+1 counter on target creature.');
  const POWER = synthetic('SYNTHETIC Two Sparks', 'Sorcery', 'You get {E}{E}.');
  const WALKER = synthetic(
    'SYNTHETIC Walker',
    'Legendary Planeswalker — Test',
    '+1: You gain 1 life.',
    { loyalty: '5' },
  );
  const DEFINED = [VORINCLEX, LAEZEL, PUT, ONE, POWER, WALKER];

  function game(
    caster: number,
    configure: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
  ) {
    let s = scenario({ seats: 3 });
    for (const card of DEFINED) s = s.define(card);
    return configure(
      s
        .seat(0)
        .library(...LIBRARY)
        .seat(1)
        .library(...LIBRARY)
        .seat(2)
        .library(...LIBRARY),
    )
      .at('precombatMain', { active: caster, turn: 3 })
      .build();
  }

  const counters = (g: ScenarioGame, name: string): number => {
    const found = Object.values(g.state.objects).find(
      (o) =>
        o.zone === 'battlefield' &&
        o.card !== null &&
        g.state.definitions[g.state.cards[o.card]?.definition ?? -1]?.name === name,
    );
    return found?.counters['+1/+1'] ?? 0;
  };

  test('the cards are valid', () => {
    for (const card of DEFINED) expect(validateCard(card)).toEqual([]);
  });

  const put = (caster: number, spell: CardDefinition, permanent: CardDefinition | null) => {
    const g = game(caster, (b) => {
      let s = b.seat(0);
      if (permanent !== null) s = s.battlefield(permanent.name);
      s = s.seat(caster).hand(spell.name);
      return s.seat(1).battlefield('Grizzly Bears');
    });
    g.act(caster).cast(spell.name, { targets: ['Grizzly Bears'], pay: true });
    settle(g);
    expect(checkInvariants(g.state)).toEqual([]);
    return counters(g, 'Grizzly Bears');
  };

  test('Vorinclex doubles what its controller puts and halves what an opponent puts, rounded down', () => {
    expect(put(0, PUT, VORINCLEX)).toBe(6);
    expect(put(1, PUT, VORINCLEX)).toBe(1);
    expect(put(2, ONE, VORINCLEX)).toBe(0);
    expect(put(2, PUT, null)).toBe(3);
  });

  test('a planeswalker of an opponent enters with half its loyalty and a [+1] puts nothing on it', () => {
    const g = game(1, (b) => b.seat(0).battlefield(VORINCLEX.name).seat(1).hand(WALKER.name));
    g.act(1).cast(WALKER.name, { pay: true });
    settle(g);
    const loyalty = () =>
      Object.values(g.state.objects).find(
        (o) => o.zone === 'battlefield' && 'loyalty' in o.counters,
      )?.counters.loyalty;
    expect(loyalty()).toBe(2);
    g.act(1).activate(WALKER.name);
    settle(g);
    expect(loyalty()).toBe(2);
    expect(g.state.seats[1]?.life).toBe(41);
  });

  test("an opponent's energy is halved, the controller's doubled", () => {
    const energy = (caster: number) => {
      const g = game(caster, (b) =>
        b.seat(0).battlefield(VORINCLEX.name).seat(caster).hand(POWER.name),
      );
      g.act(caster).cast(POWER.name, { pay: true });
      settle(g);
      return g.state.seats[caster]?.energy;
    };
    expect(energy(0)).toBe(4);
    expect(energy(1)).toBe(1);
  });

  test("Lae'zel gives one more only to what its controller puts on their creatures and themselves", () => {
    expect(put(0, PUT, LAEZEL)).toBe(3);
    const g = game(0, (b) =>
      b.seat(0).battlefield(LAEZEL.name, 'Grizzly Bears').hand(ONE.name, POWER.name),
    );
    g.act(0).cast(ONE.name, { targets: ['Grizzly Bears'], pay: true });
    settle(g);
    expect(counters(g, 'Grizzly Bears')).toBe(2);
    g.act(0).cast(POWER.name, { pay: true });
    settle(g);
    expect(g.state.seats[0]?.energy).toBe(3);
    expect(put(1, ONE, LAEZEL)).toBe(1);
  });
});

describe('Rings of Brighthearth copies an activated ability', () => {
  const RINGS = real('Rings of Brighthearth');
  const HEALER = synthetic(
    'SYNTHETIC Healing Stone',
    'Artifact',
    '{T}: You gain 3 life.\n{T}: Add {C}.',
  );

  test('the ability is copied for {2}, and the mana abilities that pay for it are not', () => {
    let s = scenario({ seats: 3 }).define(RINGS).define(HEALER);
    s = s
      .seat(0)
      .library(...LIBRARY)
      .battlefield(RINGS.name, HEALER.name, 'Mountain', 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY);
    const g = s.at('precombatMain', { active: 0, turn: 3 }).build();
    const activation = g.act(0).activate(HEALER.name, { ability: 0, pay: true });
    g.passAll();
    g.act(0).accept();
    activation.pay();
    settle(g);
    expect(g.state.seats[0]?.life).toBe(46);
    expect(g.state.pending?.kind).toBe('priority');
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Thousand-Year Storm copies for the instants and sorceries cast before', () => {
  const STORM = real('Thousand-Year Storm');
  const SPARK = synthetic('SYNTHETIC Spark', 'Instant', 'You gain 1 life.');

  const start = () => {
    const g = scenario({ seats: 3 })
      .define(STORM)
      .define(SPARK)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(STORM.name)
      .hand(SPARK.name, SPARK.name, SPARK.name)
      .seat(1)
      .library(...LIBRARY)
      .hand(SPARK.name)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    return g;
  };

  test('one copy for each earlier spell of the controller', () => {
    const g = start();
    const life: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      g.act(0).cast({ name: SPARK.name, seat: 0, zone: 'hand', nth: 0 }, { pay: true });
      settle(g);
      life.push(g.state.seats[0]?.life ?? 0);
    }
    expect(life).toEqual([41, 43, 46]);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('a spell cast while the trigger waits does not count for it', () => {
    const g = start();
    g.act(0).cast({ name: SPARK.name, seat: 0, zone: 'hand', nth: 0 }, { pay: true });
    g.act(0).cast({ name: SPARK.name, seat: 0, zone: 'hand', nth: 0 }, { pay: true });
    settle(g);
    // The first: itself. The second: itself and one copy, though both were cast before any trigger resolved.
    expect(g.state.seats[0]?.life).toBe(43);
  });
});

describe('Nyxbloom Ancient and Elesh Norn, the real cards', () => {
  const NYXBLOOM = real('Nyxbloom Ancient');
  const NORN = real('Elesh Norn, Mother of Machines');
  const GREETER = synthetic(
    'SYNTHETIC Greeter',
    'Artifact',
    'When this artifact enters, you gain 2 life.',
  );

  const start = (caster: number) =>
    scenario({ seats: 3 })
      .define(NYXBLOOM)
      .define(NORN)
      .define(GREETER)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(NYXBLOOM.name, NORN.name, 'Mountain')
      .seat(caster)
      .hand(GREETER.name)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: caster, turn: 3 })
      .build();

  test('a land tapped for mana makes three times as much', () => {
    const g = start(0);
    g.act(0).tapForMana('Mountain');
    expect(g.state.seats[0]?.manaPool).toHaveLength(3);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test.each([
    [0, 44],
    [1, 40],
    [2, 40],
  ])('an enters trigger of seat %i leaves it at %i life', (caster, life) => {
    const g = start(caster);
    g.act(caster).cast(GREETER.name, { pay: true });
    settle(g);
    expect(g.state.seats[caster]?.life).toBe(life);
    expect(checkInvariants(g.state)).toEqual([]);
  });
});
