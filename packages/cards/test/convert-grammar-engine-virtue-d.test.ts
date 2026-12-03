// The Virtue and Valor deck (issue 139), group D: the REAL Oracle text of Tithe Taker, Warbriar Blessing, Utopia Sprawl and Destiny Spinner (the corpus's golden.jsonl) goes through the
// grammar as a card with no override, reads as supported, and is played through the engine: what the text says is what happens. Three seats, so every opponent is tested.
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const load = (name: string) => {
  const found = cards.find((c) => c.name === name);
  if (found === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, JSON.stringify(imported.support)).toBe('supported');
  return imported.definition;
};
const filler = (n: number) => Array.from({ length: n }, () => 'Island');

const taker = load('Tithe Taker');
const blessing = load('Warbriar Blessing');
const spinner = load('Destiny Spinner');
const sprawl = load('Utopia Sprawl');

test("Tithe Taker: its real text lowers to the two taxes of its controller's turn and Afterlife 1", () => {
  const abilities = taker.faces[0]?.abilities ?? [];
  expect(abilities.map((a) => (a.kind === 'static' ? a.static.kind : a.kind))).toEqual(
    expect.arrayContaining(['costIncrease', 'abilityCostIncrease', 'keyword']),
  );
});

test.each([1, 2])(
  "Tithe Taker: on its controller's turn seat %i pays {1} more for a spell",
  (seat) => {
    const build = (lands: number) => {
      const b = scenario({ seats: 3 }).define(taker);
      b.seat(0)
        .battlefield(taker.name)
        .library(...filler(3));
      for (const s of [1, 2]) {
        b.seat(s)
          .hand('Lightning Bolt')
          .battlefield('Mountain', { count: lands })
          .library(...filler(3));
      }
      const g = b.at('precombatMain', { active: 0 }).build();
      for (let s = 0; s !== seat; s += 1) g.pass(s);
      return g;
    };
    const short = build(1);
    expect(() =>
      short.act(seat).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true }),
    ).toThrow(/not a legal play|cannot pay/i);
    const g = build(2);
    g.act(seat).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
  },
);

test("Tithe Taker: on an opponent's turn nobody is taxed", () => {
  const b = scenario({ seats: 3 }).define(taker);
  b.seat(0)
    .battlefield(taker.name)
    .library(...filler(3));
  b.seat(1).library(...filler(3));
  b.seat(2)
    .hand('Lightning Bolt')
    .battlefield('Mountain')
    .library(...filler(3));
  const g = b.at('precombatMain', { active: 1 }).build();
  g.pass(1);
  g.act(2).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
  g.passAll();
  g.expect.life(0, 37);
});

test('Tithe Taker: Afterlife 1 leaves a 1/1 white and black Spirit with flying when it dies', () => {
  const b = scenario({ seats: 3 }).define(taker);
  b.seat(0)
    .hand('Lightning Bolt')
    .battlefield('Mountain')
    .battlefield(taker.name, { label: 'taker' })
    .library(...filler(3));
  b.seat(1).library(...filler(3));
  b.seat(2).library(...filler(3));
  const g = b.at('precombatMain', { active: 0 }).build();
  g.act(0).cast('Lightning Bolt', { targets: ['taker'], pay: true });
  g.passAll();
  g.passAll();
  const spirits = g.find({ name: 'Spirit', zone: 'battlefield' });
  expect(spirits).toHaveLength(1);
  expect(spirits[0]?.controller).toBe(0);
});

test.each([1, 2])(
  'Warbriar Blessing: the enchanted creature fights a creature of seat %i',
  (seat) => {
    const b = scenario({ seats: 3 }).define(blessing);
    b.seat(0)
      .hand(blessing.name)
      .battlefield('Forest', { count: 3 })
      .battlefield('Grizzly Bears', { label: 'bears' })
      .library(...filler(3));
    for (const s of [1, 2]) {
      b.seat(s)
        .battlefield('Llanowar Elves', { label: `elves${s}` })
        .library(...filler(3));
    }
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(blessing.name, { targets: ['bears'], pay: true });
    g.passAll();
    g.act(0).chooseTargets(`elves${seat}`);
    g.passAll();
    g.expect.noObject(`elves${seat}`, { zone: 'battlefield' });
    // The other opponent's Elves and the enchanted Bears (2/4 with the Aura, 1 damage) are still there.
    expect(g.find({ name: 'Llanowar Elves', zone: 'battlefield' })).toHaveLength(1);
    expect(g.find({ name: 'Grizzly Bears', zone: 'battlefield' })).toHaveLength(1);
    g.expect.invariants();
  },
);

test('Warbriar Blessing: with no target chosen (up to one) nothing fights', () => {
  const b = scenario({ seats: 3 }).define(blessing);
  b.seat(0)
    .hand(blessing.name)
    .battlefield('Forest', { count: 3 })
    .battlefield('Grizzly Bears', { label: 'bears' })
    .library(...filler(3));
  b.seat(1)
    .battlefield('Llanowar Elves', { label: 'elves1' })
    .library(...filler(3));
  b.seat(2).library(...filler(3));
  const g = b.at('precombatMain', { active: 0 }).build();
  g.act(0).cast(blessing.name, { targets: ['bears'], pay: true });
  g.passAll();
  g.act(0).chooseTargets();
  g.passAll();
  expect(g.find({ name: 'Llanowar Elves', zone: 'battlefield' })).toHaveLength(1);
  expect(g.find({ name: 'Grizzly Bears', zone: 'battlefield' })[0]?.damage).toBe(0);
  g.expect.invariants();
});

test('Destiny Spinner: a target land I control becomes an X/X Elemental creature, X the enchantments I control, with trample and haste, and is still a land', () => {
  const b = scenario({ seats: 3 }).define(spinner).define(blessing);
  b.seat(0)
    .battlefield(spinner.name)
    .battlefield('Forest', { count: 4 })
    .battlefield('Forest', { label: 'land' })
    .battlefield('Grizzly Bears', { label: 'bears' })
    .battlefield(blessing.name, { attachedTo: 'bears' })
    .library(...filler(3));
  b.seat(1).library(...filler(3));
  b.seat(2).library(...filler(3));
  const g = b.at('precombatMain', { active: 0 }).build();
  g.act(0).activate(spinner.name, { targets: ['land'], pay: true });
  g.passAll();
  // The Spinner is an enchantment creature and so is the Aura: two enchantments.
  g.expect.pt('land', 2, 2);
  g.expect.derived('land', {
    types: ['land', 'creature'],
    subtypes: ['Forest', 'Elemental'],
    keywords: ['trample', 'haste'],
  });
  g.advanceTo('precombatMain', { turn: 'next' });
  g.expect.derived('land', { types: ['land'] });
});

test('Utopia Sprawl: the controller of the enchanted Forest, not the Aura, gets an additional mana of the chosen color', () => {
  const b = scenario({ seats: 3 }).define(sprawl);
  b.seat(0).library(...filler(3));
  b.seat(1)
    .battlefield('Forest', { label: 'forest' })
    .library(...filler(3));
  b.seat(2).library(...filler(3));
  b.seat(0).battlefield(sprawl.name, { attachedTo: 'forest', chosen: { color: 'R' } });
  const g = b.at('precombatMain', { active: 1 }).build();
  g.act(1).tapForMana('forest');
  g.expect.pool(1, 'GR');
  g.expect.pool(0, '');
  g.expect.pool(2, '');
});

test("Utopia Sprawl: cast on an opponent's Forest it asks its controller for the color as it enters, and that Forest then makes {G} and one mana of that color for its controller", () => {
  const b = scenario({ seats: 3 }).define(sprawl);
  b.seat(0)
    .hand(sprawl.name)
    .battlefield('Forest')
    .battlefield('Mountain')
    .library(...filler(3));
  b.seat(1)
    .battlefield('Forest', { label: 'forest' })
    .library(...filler(3));
  b.seat(2).library(...filler(3));
  const g = b.at('precombatMain', { active: 0 }).build();
  g.act(0).cast(sprawl.name, { targets: ['forest'], pay: true });
  g.passAll();
  g.expect.pending('chooseOption', 0);
  g.act(0).chooseOption('U');
  g.passAll();
  g.expect.zone(sprawl.name, 'battlefield');
  g.pass(0);
  g.act(1).tapForMana('forest');
  g.expect.pool(1, 'GU');
  g.expect.pool(0, '');
});
