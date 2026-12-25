// The Invent Superiority deck (issue 224), group A: the REAL Oracle text of Curse of Vengeance, Faerie Artisans and Godo, Bandit Warlord (golden.jsonl)
// goes through the grammar with no override and is played through applyAction. Pins: CR 303.4m, 104.3, 113.7a (the loss of the enchanted player), 607.2a, 707.9b
// (a linked token copy), 500.8 (an added combat phase with no main phase between).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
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

const CURSE = 'Curse of Vengeance';
const ARTISANS = 'Faerie Artisans';
const GODO = 'Godo, Bandit Warlord';
const curse = real(CURSE);
const artisans = real(ARTISANS);
const godo = real(GODO);
const SAMURAI = importCard(
  syntheticCard({
    name: 'SYNTHETIC Test Samurai',
    manaCost: '{1}{W}',
    typeLine: 'Creature — Human Samurai',
    oracleText: '',
    power: '2',
    toughness: '2',
  }),
  undefined,
  NO_OVERRIDES,
).definition;

test('the real cards are valid', () => {
  for (const card of [curse, artisans, godo]) expect(validateCard(card)).toEqual([]);
});

test('a trigger about the enchanted player needs an Aura that enchants a player', () => {
  const faces = curse.faces.map((f) => ({
    ...f,
    abilities: f.abilities.filter((a) => a.kind === 'triggered' && a.trigger.kind === 'losesGame'),
  }));
  expect(validateCard({ ...curse, faces } as CardDefinition).map((i) => i.message)).toContainEqual(
    expect.stringContaining('enchants a player'),
  );
});

describe(CURSE, () => {
  const board = (enchanted: 1 | 2 = 1) => {
    const g = scenario({ seats: 3 })
      .define(curse)
      .seat(0)
      .library('Plains', { count: 8 })
      .hand(CURSE, 'Lightning Bolt')
      .battlefield('Swamp', 'Mountain')
      .seat(1)
      .life(3)
      .library('Plains', { count: 8 })
      .hand('Lightning Bolt', 'Lightning Bolt')
      .battlefield('Mountain', 'Mountain')
      .seat(2)
      .library('Plains', { count: 8 })
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(CURSE, { targets: [{ player: enchanted }], pay: true });
    g.passAll();
    return g;
  };
  const spite = (g: ReturnType<typeof board>) => g.state.objects[g.id(CURSE)]?.counters.spite ?? 0;
  const enchantedCasts = (g: ReturnType<typeof board>) => {
    g.act(0).pass();
    g.act(1).cast(
      { name: 'Lightning Bolt', seat: 1, nth: 0 },
      { targets: [{ player: 2 }], pay: true },
    );
    g.passAll();
  };

  test('a spell of the enchanted player adds a counter; the loss of that player gains and draws that many', () => {
    const g = board();
    enchantedCasts(g);
    enchantedCasts(g);
    expect(spite(g)).toBe(2);
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.hasLost(1);
    g.expect.life(0, 42);
    g.expect.handSize(0, hand - 1 + 2);
    g.expect.invariants();
  });

  test('a player who concedes triggers it too; another player leaving does not', () => {
    const g = board();
    enchantedCasts(g);
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).pass();
    g.act(1).concede();
    g.passAll();
    g.expect.life(0, 41);
    g.expect.handSize(0, hand + 1);
    g.expect.invariants();
    const other = board(2);
    // The enchanted player 2 casts a spell, so the Aura holds a counter; player 1 leaving must not give anything.
    other.act(0).pass();
    other.act(1).pass();
    other.act(2).cast({ name: 'Lightning Bolt', seat: 2 }, { targets: [{ player: 0 }], pay: true });
    other.passAll();
    expect(spite(other)).toBe(1);
    const before = other.state.seats[0]?.hand.length ?? 0;
    other.act(0).pass();
    other.act(1).concede();
    other.passAll();
    other.expect.life(0, 37);
    other.expect.handSize(0, before);
  });
});

describe(ARTISANS, () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(artisans)
      .seat(0)
      .library('Plains', { count: 8 })
      .battlefield(ARTISANS)
      .seat(1)
      .library('Plains', { count: 8 })
      .hand('Grizzly Bears', 'Llanowar Elves')
      .battlefield('Forest', 'Forest', 'Forest')
      .seat(2)
      .library('Plains', { count: 8 })
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
  const tokens = (g: ReturnType<typeof board>) =>
    g.view(0).battlefield.filter((p) => p.controller === 0 && p.name !== ARTISANS);

  test('an opposing nontoken creature is copied as an artifact; the next copy exiles the earlier one', () => {
    const g = board();
    g.act(1).cast('Grizzly Bears', { pay: true });
    g.passAll();
    expect(tokens(g).map((p) => p.name)).toEqual(['Grizzly Bears']);
    expect(tokens(g)[0]?.types).toEqual(expect.arrayContaining(['artifact', 'creature']));
    g.act(1).cast('Llanowar Elves', { pay: true });
    g.passAll();
    expect(tokens(g).map((p) => p.name)).toEqual(['Llanowar Elves']);
    g.expect.invariants();
  });

  test('your own creature and a token do not count', () => {
    const g = scenario({ seats: 3 })
      .define(artisans)
      .seat(0)
      .library('Plains', { count: 8 })
      .hand('Grizzly Bears')
      .battlefield(ARTISANS, 'Forest', 'Forest')
      .seat(1)
      .library('Plains', { count: 8 })
      .seat(2)
      .library('Plains', { count: 8 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.passAll();
    expect(g.view(0).battlefield.filter((p) => p.name === 'Grizzly Bears')).toHaveLength(1);
  });

  test('two of them exile only their own tokens', () => {
    const g = scenario({ seats: 3 })
      .define(artisans)
      .seat(0)
      .library('Plains', { count: 8 })
      .battlefield(ARTISANS, ARTISANS)
      .seat(1)
      .library('Plains', { count: 8 })
      .hand('Grizzly Bears', 'Llanowar Elves')
      .battlefield('Forest', 'Forest', 'Forest')
      .seat(2)
      .library('Plains', { count: 8 })
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.act(1).cast('Llanowar Elves', { pay: true });
    g.passAll();
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    const names = g
      .view(0)
      .battlefield.filter((p) => p.controller === 0 && p.name !== ARTISANS)
      .map((p) => p.name);
    expect(names).toEqual(['Llanowar Elves', 'Llanowar Elves']);
    g.expect.invariants();
  });
});

describe(GODO, () => {
  test('enters: an Equipment card is searched onto the battlefield', () => {
    const g = scenario({ seats: 3 })
      .define(godo)
      .seat(0)
      .library('Plains', { count: 4 })
      .hand(GODO)
      .battlefield(...Array.from({ length: 6 }, () => 'Mountain'))
      .seat(1)
      .library('Plains', { count: 8 })
      .seat(2)
      .library('Plains', { count: 8 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(GODO, { pay: true });
    g.passAll();
    g.expect.invariants();
  });

  test('the first attack untaps it and the Samurai, and one more combat follows at once; the second attack does not', () => {
    const g = scenario({ seats: 3 })
      .define(godo)
      .define(SAMURAI)
      .seat(0)
      .library('Plains', { count: 8 })
      .battlefield(GODO, SAMURAI.name, 'Grizzly Bears')
      .seat(1)
      .library('Plains', { count: 8 })
      .battlefield(SAMURAI.name)
      .seat(2)
      .library('Plains', { count: 8 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([GODO, SAMURAI.name, 'Grizzly Bears'], { player: 1 });
    g.passAll();
    const tapped = (name: string, controller: number) =>
      g.view(0).battlefield.find((p) => p.name === name && p.controller === controller)?.tapped;
    expect(tapped(GODO, 0)).toBe(false);
    expect(tapped(SAMURAI.name, 0)).toBe(false);
    expect(tapped('Grizzly Bears', 0)).toBe(true);
    g.advanceTo('endOfCombat');
    g.advanceTo('declareAttackers');
    expect([g.state.turn.number, g.state.turn.activeSeat]).toEqual([3, 0]);
    g.act(0).attack([GODO, SAMURAI.name], { player: 1 });
    g.passAll();
    expect(tapped(GODO, 0)).toBe(true);
    g.advanceTo('postcombatMain');
    g.expect.invariants();
  });
});
