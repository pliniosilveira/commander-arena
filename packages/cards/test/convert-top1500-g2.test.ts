// Top 1,500 cards, group 2: the REAL Oracle texts (golden.jsonl) through the grammar with no override, played through applyAction.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { applyAction, getLegalActions, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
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
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

describe('Razorkin Needlehead', () => {
  test('has first strike only during its controller’s turn, and pings a drawing opponent', () => {
    const card = real('Razorkin Needlehead');
    for (const active of [0, 1, 2] as const) {
      const g = scenario({ seats: 3 })
        .define(card)
        .seat(0)
        .battlefield(card.name)
        .seat(1)
        .library('Plains', 'Plains')
        .seat(2)
        .library('Plains', 'Plains')
        .at('precombatMain', { active, turn: 4 })
        .build();
      g.expect.derived(card.name, { keywords: active === 0 ? ['firstStrike'] : [] });
    }
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .battlefield(card.name)
      .seat(1)
      .library('Plains', 'Plains')
      .at('upkeep', { active: 1, turn: 4 })
      .build();
    g.advanceTo('precombatMain');
    g.expect.life(1, 39);
    g.expect.life(2, 40);
  });
});

describe('City of Traitors', () => {
  const card = real('City of Traitors');
  const game = () =>
    scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .hand(card.name, 'Plains')
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('playing it does not sacrifice it; playing another land does', () => {
    const g = game();
    g.act(0).playLand(card.name);
    g.passAll();
    g.expect.zone(card.name, 'battlefield');
  });

  test('playing another land sacrifices it', () => {
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .battlefield(card.name)
      .hand('Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).playLand('Plains');
    g.passAll();
    g.expect.zone(card.name, 'graveyard');
  });

  test('another player’s land does not', () => {
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .battlefield(card.name)
      .seat(1)
      .library('Plains')
      .hand('Plains')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).playLand('Plains');
    g.passAll();
    g.expect.zone(card.name, 'battlefield');
  });
});

describe('Vivi Ornitier', () => {
  const card = real('Vivi Ornitier');
  const game = (active: 0 | 1, power: number) =>
    scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .battlefield(card.name, { counters: { '+1/+1': power } })
      .library('Island', 'Island')
      .seat(1)
      .library('Island', 'Island')
      .at('precombatMain', { active, turn: 4 })
      .build();

  test('adds as much blue and red mana as its power, once, on its controller’s turn', () => {
    const g = game(0, 3);
    g.act(0).tapForMana(card.name, { combination: 'URR' });
    g.expect.pool(0, 'URR');
    expect(g.act(0).try.tapForMana(card.name, { combination: 'URR' }).ok).toBe(false);
  });

  test('not on another player’s turn', () => {
    const g = game(1, 3);
    g.act(1).pass();
    expect(g.act(0).try.tapForMana(card.name, { combination: 'URR' }).ok).toBe(false);
  });

  test('a large power offers only blue and red', () => {
    const g = game(0, 40);
    g.act(0).tapForMana(card.name, { combination: { U: 20, R: 20 } });
    g.expect.pool(0, { U: 20, R: 20 });
  });

  test('the payment planner pays with it, and its outcomes are only blue and red', () => {
    const g = scenario()
      .define(card)
      .seat(0)
      .battlefield(card.name, { counters: { '+1/+1': 2 } })
      .hand('Lightning Bolt')
      .at('precombatMain', { active: 0, turn: 4 })
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 36);
  });

  test('a noncreature spell grows it and pings each opponent', () => {
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .battlefield(card.name, 'Mountain')
      .hand('Lightning Bolt')
      .at('precombatMain', { active: 0, turn: 4 })
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.counters(card.name, { '+1/+1': 1 });
    g.expect.life(1, 36);
    g.expect.life(2, 39);
  });
});

describe('Forensic Gadgeteer', () => {
  const card = real('Forensic Gadgeteer');
  const face = card.faces[0] as CardDefinition['faces'][number];
  const RELAY: CardDefinition = {
    ...card,
    name: 'SYNTHETIC Relay',
    oracleId: 'synthetic-relay',
    faces: [
      {
        ...face,
        name: 'SYNTHETIC Relay',
        manaCost: ['1'],
        power: null,
        toughness: null,
        types: ['artifact'],
        subtypes: [],
        colors: [],
        oracleText: '{2}, {T}: Draw a card.\n{3}: Add {G}.',
        abilities: [
          {
            kind: 'activated',
            cost: [{ kind: 'mana', symbols: ['2'] }, { kind: 'tap' }],
            effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
          },
          {
            kind: 'mana',
            cost: [{ kind: 'mana', symbols: ['3'] }],
            production: { kind: 'fixed', mana: ['G'] },
          },
        ],
      },
    ],
  };
  const game = () =>
    scenario({ seats: 3 })
      .define(card)
      .define(RELAY)
      .seat(0)
      .battlefield(card.name, 'SYNTHETIC Relay', 'Forest', 'Forest')
      .library('Island', 'Island')
      .at('precombatMain', { active: 0, turn: 4 })
      .build();

  test('takes one off activation costs, mana abilities too, keeping one mana', () => {
    const g = game();
    g.act(0).tapForMana('Forest[0]');
    g.act(0).activate('SYNTHETIC Relay', { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
    const h = game();
    h.act(0).tapForMana('Forest[0]');
    h.act(0).tapForMana('Forest[1]');
    h.act(0).tapForMana('SYNTHETIC Relay', { ability: 1 });
    h.expect.pool(0, 'G');
  });

  test('investigates when its controller casts an artifact spell', () => {
    const g = scenario()
      .define(card)
      .define(RELAY)
      .seat(0)
      .hand('SYNTHETIC Relay')
      .battlefield(card.name, 'Forest')
      .at('precombatMain', { active: 0, turn: 4 })
      .build();
    g.act(0).cast('SYNTHETIC Relay', { pay: true });
    g.passAll();
    g.expect.zone('Clue', 'battlefield');
  });
});

describe('Teferi, Time Raveler', () => {
  const card = real('Teferi, Time Raveler');
  const BOLT = 'Lightning Bolt';
  const game = (active: 0 | 1) =>
    scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .battlefield(card.name, 'Mountain')
      .hand('Divination')
      .library('Island', 'Island', 'Island', 'Island')
      .seat(1)
      .battlefield('Mountain')
      .hand(BOLT)
      .library('Island', 'Island', 'Island')
      .seat(2)
      .battlefield('Mountain')
      .hand(BOLT)
      .library('Island', 'Island', 'Island')
      .at('precombatMain', { active, turn: 4 })
      .build();

  test('each opponent casts only when a sorcery could be cast; its controller is free', () => {
    const g = game(0);
    g.act(0).pass();
    expect(g.act(1).try.cast(BOLT + '[0]').ok).toBe(false);
    const h = game(1);
    h.act(1).cast(BOLT + '[0]', { targets: [{ player: 0 }], pay: true });
    h.expect.stack([BOLT]);
    // Not with something on the stack, even in their own main phase.
    h.act(1).pass();
    expect(h.act(2).try.cast(BOLT + '[0]').ok).toBe(false);
  });

  test('an opponent’s cascade casts nothing, as no card can be cast while it resolves', () => {
    const face = card.faces[0] as CardDefinition['faces'][number];
    const elf: CardDefinition = {
      ...card,
      name: 'SYNTHETIC Cascader',
      oracleId: 'synthetic-cascader',
      faces: [
        {
          ...face,
          name: 'SYNTHETIC Cascader',
          manaCost: ['3'],
          supertypes: [],
          types: ['sorcery'],
          subtypes: [],
          loyalty: null,
          oracleText: 'Cascade',
          abilities: [{ kind: 'keyword', keyword: { kind: 'cascade' } }],
        },
      ],
    };
    const g = scenario({ seats: 3 })
      .define(card)
      .define(elf)
      .seat(0)
      .battlefield(card.name)
      .library('Island', 'Island')
      .seat(1)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .hand(elf.name)
      .library('Lightning Bolt', 'Island')
      .seat(2)
      .library('Island')
      .at('precombatMain', { active: 1, turn: 4 })
      .build();
    g.act(1).cast(elf.name, { pay: true });
    g.passAll();
    // No "you may cast it" is asked.
    g.expect.pending('priority');
    g.expect.noEvent({ kind: 'spellCast', seat: 1, card: 'Lightning Bolt' });
    g.expect.life(0, 40);
  });

  test('+1 lets sorceries be cast as though they had flash, until the next turn', () => {
    const g = scenario({ seats: 2 })
      .define(card)
      .seat(0)
      .battlefield(card.name, 'Island', 'Island', 'Island')
      .hand('Divination')
      .library('Island', 'Island', 'Island', 'Island')
      .seat(1)
      .library('Island', 'Island', 'Island')
      .at('precombatMain', { active: 0, turn: 4 })
      .build();
    g.act(0).activate(card.name, { ability: 1 });
    g.passAll();
    g.advanceTo('upkeep');
    g.act(1).pass();
    g.act(0).cast('Divination', { pay: true });
    g.passAll();
    g.expect.handSize(0, 2);
  });
});

describe('Chromatic Orrery', () => {
  const card = real('Chromatic Orrery');
  const game = () =>
    scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .battlefield(card.name, 'Forest', 'Forest')
      .hand('Lightning Bolt', 'Counterspell', 'Grizzly Bears')
      .library('Island', 'Island', 'Island', 'Island')
      .seat(1)
      .battlefield('Mountain')
      .hand('Llanowar Elves')
      .library('Island')
      .seat(2)
      .library('Island')
      .at('precombatMain', { active: 0, turn: 4 })
      .build();

  test('its colorless mana and any other mana pay every color, for its controller only', () => {
    const g = game();
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield');
    const h = game();
    h.act(0).tapForMana(card.name);
    h.expect.pool(0, 'CCCCC');
    h.act(0).cast('Grizzly Bears', { pay: true });
    h.passAll();
    h.expect.zone('Grizzly Bears', 'battlefield');
    // An opponent has no such permission: a Mountain does not pay green.
    const k = game();
    k.advanceTo('upkeep');
    k.advanceTo('precombatMain');
    k.act(1).tapForMana('Mountain');
    expect(k.act(1).try.cast('Llanowar Elves').ok).toBe(false);
  });

  test('draws a card for each color among permanents its controller has', () => {
    const g = scenario()
      .define(card)
      .seat(0)
      .battlefield(card.name, 'Grizzly Bears', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .library('Island', 'Island', 'Island', 'Island')
      .at('precombatMain', { active: 0, turn: 4 })
      .build();
    g.act(0).activate(card.name, { pay: true });
    g.passAll();
    // Green is the only color among them.
    g.expect.handSize(0, 1);
  });
});

describe("Liberator, Urza's Battlethopter", () => {
  const card = real("Liberator, Urza's Battlethopter");
  const game = () =>
    scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .battlefield(card.name, 'Island', 'Island', 'Island', 'Island', 'Island', 'Mountain')
      .hand('Sol Ring', 'Lightning Bolt', 'Grizzly Bears')
      .library('Island')
      .seat(1)
      .library('Island')
      .seat(2)
      .library('Island')
      .at('upkeep', { active: 1, turn: 4 })
      .build();

  test('artifact spells may be cast at any time, others may not', () => {
    const g = game();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).tapForMana('Island[0]').tapForMana('Island[1]');
    expect(g.act(0).try.cast('Grizzly Bears').ok).toBe(false);
    g.act(0).cast('Sol Ring', { pay: true });
    g.passAll();
    g.expect.zone('Sol Ring', 'battlefield');
  });

  test('grows when more mana is spent on a spell than its power', () => {
    const g = game();
    g.act(1).pass();
    g.act(2).pass();
    // One mana is not greater than 1 power.
    g.act(0).cast('Sol Ring', { pay: true });
    g.passAll();
    g.expect.counters(card.name, { '+1/+1': 0 });
    const h = scenario()
      .define(card)
      .seat(0)
      .battlefield(card.name, 'Forest', 'Forest')
      .hand('Grizzly Bears')
      .library('Island')
      .at('precombatMain', { active: 0, turn: 4 })
      .build();
    h.act(0).cast('Grizzly Bears', { pay: true });
    h.passAll();
    h.expect.counters(card.name, { '+1/+1': 1 });
  });
});

describe('Forge Anew', () => {
  const card = real('Forge Anew');
  const hammer = real('Swiftfoot Boots');
  const game = (active: 0 | 1) =>
    scenario({ seats: 3 })
      .define(card)
      .define(hammer)
      .seat(0)
      .battlefield(
        card.name,
        `${hammer.name}`,
        hammer.name,
        'Grizzly Bears',
        'Plains',
        'Plains',
        'Plains',
      )
      .library('Island', 'Island')
      .seat(1)
      .library('Island', 'Island')
      .seat(2)
      .library('Island', 'Island')
      .at('upkeep', { active, turn: 4 })
      .build();

  test('the first equip of your turn is free and at instant speed, the second is paid', () => {
    const g = game(0);
    g.act(0).activate(`${hammer.name}[0]`, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.derived('Grizzly Bears', { keywords: ['hexproof', 'haste'] });
    // The first was free and the second costs {1}: exactly one Plains is tapped after both.
    g.act(0).activate(`${hammer.name}[1]`, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    const untapped = [0, 1, 2].filter((n) => g.act(0).try.tapForMana(`Plains[${n}]`).ok);
    expect(untapped).toHaveLength(2);
  });

  test("on another player's turn equip is neither free nor at instant speed", () => {
    const g = game(1);
    g.act(1).pass();
    g.act(2).pass();
    for (const n of [0, 1, 2]) g.act(0).tapForMana(`Plains[${n}]`);
    expect(g.act(0).try.activate(`${hammer.name}[0]`).ok).toBe(false);
  });
});

describe('Marvin, Murderous Mimic', () => {
  const card = real('Marvin, Murderous Mimic');
  const face = card.faces[0] as CardDefinition['faces'][number];
  const pinger: CardDefinition = {
    ...card,
    name: 'SYNTHETIC Pinger',
    oracleId: 'synthetic-pinger',
    faces: [
      {
        ...face,
        name: 'SYNTHETIC Pinger',
        supertypes: [],
        types: ['creature'],
        subtypes: [],
        power: 1,
        toughness: 1,
        oracleText: '{T}: This creature deals 1 damage to any target.',
        abilities: [
          {
            kind: 'activated',
            cost: [{ kind: 'tap' }],
            targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
            effect: { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } },
          },
        ],
      },
    ],
  };
  const game = (...others: string[]) =>
    scenario({ seats: 3 })
      .define(card)
      .define(pinger)
      .seat(0)
      .battlefield(card.name, ...others, 'Island')
      .library('Island')
      .seat(1)
      .battlefield(pinger.name)
      .library('Island')
      .seat(2)
      .library('Island')
      .at('precombatMain', { active: 0, turn: 4 })
      .build();

  test('has the activated abilities of the other creatures its controller has', () => {
    const g = game(pinger.name, 'Llanowar Elves');
    // The mana ability of the Elves, and the Sorcerer's ping, which keeps resolving when the Sorcerer is gone.
    g.act(0).tapForMana(card.name);
    g.expect.pool(0, 'G');
    const h = game(pinger.name);
    h.act(0).activate(card.name, { targets: [{ player: 2 }] });
    h.passAll();
    h.expect.life(2, 39);
  });

  test("an opponent's creature gives nothing, and it has no ability of its own", () => {
    const g = game();
    expect(() => g.act(0).activate(card.name)).toThrow(/no activated ability/);
  });
});

describe("Agatha's Soul Cauldron", () => {
  const card = real("Agatha's Soul Cauldron");
  const face = card.faces[0] as CardDefinition['faces'][number];
  const pinger: CardDefinition = {
    ...card,
    name: 'SYNTHETIC Red Pinger',
    oracleId: 'synthetic-red-pinger',
    faces: [
      {
        ...face,
        name: 'SYNTHETIC Red Pinger',
        supertypes: [],
        types: ['creature'],
        subtypes: [],
        power: 1,
        toughness: 1,
        oracleText: '{R}: This creature deals 1 damage to any target.',
        abilities: [
          {
            kind: 'activated',
            cost: [{ kind: 'mana', symbols: ['R'] }],
            targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
            effect: { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } },
          },
        ],
      },
    ],
  };
  const game = () =>
    scenario({ seats: 3 })
      .define(card)
      .define(pinger)
      .seat(0)
      .battlefield(card.name, 'Grizzly Bears', 'Llanowar Elves', 'Island')
      .library('Island')
      .seat(1)
      .graveyard(pinger.name, 'Lightning Bolt')
      .library('Island')
      .seat(2)
      .library('Island')
      .at('precombatMain', { active: 0, turn: 4 })
      .build();

  test('a creature card exiled with it gives a countered creature its abilities, paid with any mana', () => {
    const g = game();
    g.act(0).activate(card.name, { targets: [pinger.name] });
    g.passAll();
    g.expect.zone(pinger.name, 'exile');
    // The reflexive ability asks which creature gets the counter.
    g.act(0).chooseTargets('Grizzly Bears');
    g.passAll();
    g.expect.counters('Grizzly Bears', { '+1/+1': 1 });
    // Blue mana pays the red cost.
    g.act(0)
      .tapForMana('Island')
      .activate('Grizzly Bears', { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 39);
    // The creature without a counter has none of them.
    expect(() => g.act(0).activate('Llanowar Elves')).toThrow(/no activated ability/);
  });

  test('mana of any color pays abilities of creatures only, not spells', () => {
    const g = scenario()
      .define(card)
      .seat(0)
      .battlefield(card.name, 'Island')
      .hand('Lightning Bolt')
      .library('Island')
      .at('precombatMain', { active: 0, turn: 4 })
      .build();
    g.act(0).tapForMana('Island');
    expect(g.act(0).try.cast('Lightning Bolt').ok).toBe(false);
  });

  test('a card that is no creature card gives no counter', () => {
    const g = game();
    g.act(0).activate(card.name, { targets: ['Lightning Bolt'] });
    g.passAll();
    g.expect.zone('Lightning Bolt', 'exile');
    g.expect.counters('Grizzly Bears', { '+1/+1': 0 });
    g.expect.stack([]);
  });
});

describe('what a player is offered with these cards on the battlefield', () => {
  const names = [
    'Teferi, Time Raveler',
    'Chromatic Orrery',
    'Forge Anew',
    "Liberator, Urza's Battlethopter",
    'Marvin, Murderous Mimic',
    "Agatha's Soul Cauldron",
  ];

  test('every legal action offered is accepted, turn after turn', () => {
    const cards = names.map(real);
    const boots = real('Swiftfoot Boots');
    const builder = scenario({ seats: 3 }).define(boots);
    for (const c of cards) builder.define(c);
    for (const seat of [0, 1, 2] as const) {
      builder
        .seat(seat)
        .battlefield('Island', 'Forest', 'Mountain', 'Grizzly Bears', 'Llanowar Elves')
        .hand('Lightning Bolt', 'Counterspell', 'Grizzly Bears')
        .graveyard('Llanowar Elves')
        .library('Island', 'Forest', 'Mountain', 'Lightning Bolt', 'Island', 'Forest');
    }
    builder.seat(0).battlefield(...names, boots.name);
    let state = builder.at('precombatMain', { active: 0, turn: 4 }).build().state;
    for (let step = 0; step < 300 && state.pending !== null && state.result === null; step += 1) {
      const { seat } = state.pending;
      const actions = getLegalActions(state, seat);
      const action = actions[(step * 7 + 3) % Math.max(1, actions.length)];
      if (action === undefined) break;
      const next = applyAction(state, seat, action);
      expect(next.ok, `${step}: ${JSON.stringify(action)}`).toBe(true);
      if (!next.ok) return;
      state = next.state;
    }
  });
});
