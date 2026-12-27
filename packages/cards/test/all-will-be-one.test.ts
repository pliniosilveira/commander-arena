// All Will Be One: its REAL Oracle text (golden.jsonl) through the grammar with no override, played through applyAction. "Whenever you put one or more counters on a permanent or
// player" (CR 122.6, 603.2c): once for each permanent or player, for the counters put there at once, whatever their kinds and sources. The other cards are SYNTHETIC.
import { readFileSync } from 'node:fs';
import type { CardDefinition, SeatId } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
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
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

function made(card: NonNullable<Parameters<typeof syntheticCard>[0]>): CardDefinition {
  const imported = importCard(syntheticCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, card.name).toEqual([]);
  expect(imported.support.status, card.name).toBe('supported');
  return imported.definition;
}

const AWBO = real('All Will Be One');
const spell = (name: string, oracleText: string) =>
  made({ name: `SYNTHETIC ${name}`, manaCost: '{0}', typeLine: 'Instant', oracleText });
const creature = (name: string, oracleText: string, power = 1, toughness = 4) =>
  made({
    name: `SYNTHETIC ${name}`,
    manaCost: '{0}',
    typeLine: 'Creature — Beast',
    oracleText,
    power: String(power),
    toughness: String(toughness),
  });

const ALEXIOS = real('Alexios, Deimos of Kosmos');
const PROMISE = real('Promise of Loyalty');
const SHADRIX = real('Shadrix Silverquill');
const PRICE = creature('Price', 'Put a -1/-1 counter on ~: You gain 1 life.');
const MOVE = spell('Move', 'Move all counters from target creature onto another target creature.');
const GROW = spell('Grow', 'Put two +1/+1 counters on target creature.');
const ANTHEM = spell('Anthem', 'Put a +1/+1 counter on each creature you control.');
const KINDS = spell('Kinds', 'Put two +1/+1 counters and a flying counter on target creature.');
const PAIR = spell('Pair', 'Put a flying counter and a lifelink counter on target creature.');
const TWICE = spell('Twice', 'Put a +1/+1 counter on target creature. Put a +1/+1 counter on it.');
const SPREAD = spell('Spread', 'Proliferate.');
const CHARGE = spell('Charge', 'You get {E}{E}{E}.');
const DOUBLER = spell('Doubler', 'Double the number of each kind of counter on target creature.');
const BEAR = creature('Bear', '', 2, 2);
const WALL = creature('Wall', 'Defender', 0, 8);
const TOXIC1 = creature('Toxic One', 'Toxic 1');
const TOXIC2 = creature('Toxic Two', 'Toxic 2');
const BOTH = creature('Both', 'Infect\nToxic 2', 3);
const INFECT = creature('Infector', 'Infect', 2);
const WITHER = creature('Witherer', 'Wither', 3);
const EGG = creature('Egg', '~ enters with three +1/+1 counters on it.', 0, 0);
const WALKER = made({
  name: 'SYNTHETIC Walker',
  manaCost: '{0}',
  typeLine: 'Legendary Planeswalker — Synthetic',
  oracleText: '+2: You gain 1 life.',
  loyalty: '3',
});

const CARDS = [
  AWBO,
  ALEXIOS,
  PROMISE,
  SHADRIX,
  PRICE,
  MOVE,
  GROW,
  ANTHEM,
  KINDS,
  PAIR,
  TWICE,
  SPREAD,
  CHARGE,
  DOUBLER,
  BEAR,
  WALL,
  TOXIC1,
  TOXIC2,
  BOTH,
  INFECT,
  WITHER,
  EGG,
  WALKER,
];

function table(
  configure: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
  seats = 3,
) {
  let s = scenario({ seats });
  for (const card of CARDS) s = s.define(card);
  for (let i = 0; i < seats; i += 1) s = s.seat(i).library('Plains', 'Plains', 'Plains');
  return configure(s).at('precombatMain', { active: 0, turn: 3 }).build();
}

const life = (g: ScenarioGame, n: number) => g.state.seats[n]?.life ?? 0;

/** Attacks with `attack` and blocks with `block`, up to the triggers of the combat damage. */
function fight(
  g: ScenarioGame,
  attack: readonly { attacker: string; target: { player: SeatId } }[],
  block: readonly { blocker: string; attacker: string }[] = [],
): void {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(g.state.turn.activeSeat).declareAttackers(attack);
  for (let i = 0; i < 60; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'declareBlockers') g.act(d.seat).declareBlockers(block);
    else if (d?.kind === 'priority' && g.state.stack.length === 0) {
      if (g.state.turn.step === 'combatDamage') return;
      g.act(d.seat).pass();
    } else return;
  }
}

/** Resolves everything, pointing every All Will Be One trigger at seat 1; the amounts dealt, one for each of its triggers. */
function triggers(g: ScenarioGame, at: SeatId = 1): number[] {
  const dealt: number[] = [];
  for (let i = 0; i < 200; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'orderTriggers') g.act(d.seat).orderTriggers(...d.triggers.map((_, n) => n));
    else if (d?.kind === 'targets') g.act(d.seat).chooseTargets({ player: at });
    else if (d?.kind === 'priority' && g.state.stack.length > 0) {
      const before = life(g, at);
      g.act(d.seat).pass();
      if (life(g, at) < before) dealt.push(before - life(g, at));
    } else return dealt.sort((a, b) => a - b);
  }
  throw new Error('the stack does not empty');
}

test('the real card is valid and supported', () => {
  for (const card of CARDS) expect(validateCard(card)).toEqual([]);
});

describe('counters on permanents', () => {
  test('two counters on one creature deal 2 damage once', () => {
    const g = table((b) => b.seat(0).battlefield(AWBO.name, BEAR.name).hand(GROW.name));
    g.act(0).cast(GROW.name, { targets: [BEAR.name], pay: true });
    expect(triggers(g)).toEqual([2]);
  });

  test('a counter on each creature triggers once for each creature', () => {
    const g = table((b) =>
      b.seat(0).battlefield(AWBO.name, BEAR.name, WALL.name).hand(ANTHEM.name),
    );
    g.act(0).cast(ANTHEM.name, { pay: true });
    expect(triggers(g)).toEqual([1, 1]);
  });

  test.each([
    ['a counted list of kinds', KINDS, 3],
    ['a list of single kinds', PAIR, 2],
  ])('%s on one creature is one putting', (_, card, total) => {
    const g = table((b) => b.seat(0).battlefield(AWBO.name, BEAR.name).hand(card.name));
    g.act(0).cast(card.name, { targets: [BEAR.name], pay: true });
    expect(triggers(g)).toEqual([total]);
  });

  test('two sentences are two puttings', () => {
    const g = table((b) => b.seat(0).battlefield(AWBO.name, BEAR.name).hand(TWICE.name));
    g.act(0).cast(TWICE.name, { targets: [BEAR.name], pay: true });
    expect(triggers(g)).toEqual([1, 1]);
  });

  test('doubling every kind on one creature is one putting', () => {
    const g = table((b) =>
      b
        .seat(0)
        .battlefield(AWBO.name)
        .battlefield(BEAR.name, { counters: { '+1/+1': 2, charge: 1 } })
        .hand(DOUBLER.name),
    );
    g.act(0).cast(DOUBLER.name, { targets: [BEAR.name], pay: true });
    expect(triggers(g)).toEqual([3]);
  });

  test('a creature that enters with counters', () => {
    const g = table((b) => b.seat(0).battlefield(AWBO.name).hand(EGG.name));
    g.act(0).cast(EGG.name, { pay: true });
    expect(triggers(g)).toEqual([3]);
  });

  test('a planeswalker that enters with loyalty, and a loyalty cost', () => {
    const g = table((b) => b.seat(0).battlefield(AWBO.name).hand(WALKER.name));
    g.act(0).cast(WALKER.name, { pay: true });
    expect(triggers(g)).toEqual([3]);
    g.act(0).activate(WALKER.name);
    expect(triggers(g)).toEqual([2]);
  });
});

describe('counters on players', () => {
  test('energy', () => {
    const g = table((b) => b.seat(0).battlefield(AWBO.name).hand(CHARGE.name));
    g.act(0).cast(CHARGE.name, { pay: true });
    expect(triggers(g)).toEqual([3]);
  });

  test('proliferate is one putting for each permanent and player, all kinds together', () => {
    const g = table((b) =>
      b
        .seat(0)
        .battlefield(AWBO.name)
        .battlefield(BEAR.name, { counters: { '+1/+1': 1, charge: 1 } })
        .hand(SPREAD.name)
        .seat(2)
        .poison(1)
        .rad(1),
    );
    g.act(0).cast(SPREAD.name, { pay: true });
    g.passAll();
    g.choose({ kind: 'choosePermanents', objects: [g.id(BEAR.name)], players: [2] });
    expect(triggers(g)).toEqual([2, 2]);
  });
});

describe('combat', () => {
  test('two creatures with toxic on one player are one putting', () => {
    const g = table((b) => b.seat(0).battlefield(AWBO.name, TOXIC1.name, TOXIC2.name));
    fight(g, [
      { attacker: TOXIC1.name, target: { player: 2 } },
      { attacker: TOXIC2.name, target: { player: 2 } },
    ]);
    expect(triggers(g)).toEqual([3]);
    expect(g.state.seats[2]?.poison).toBe(3);
  });

  test('infect and toxic of one creature are one putting', () => {
    const g = table((b) => b.seat(0).battlefield(AWBO.name, BOTH.name));
    fight(g, [{ attacker: BOTH.name, target: { player: 2 } }]);
    expect(triggers(g)).toEqual([5]);
  });

  test('toxic on two players is one putting for each', () => {
    const g = table((b) => b.seat(0).battlefield(AWBO.name, TOXIC1.name, TOXIC2.name));
    fight(g, [
      { attacker: TOXIC1.name, target: { player: 1 } },
      { attacker: TOXIC2.name, target: { player: 2 } },
    ]);
    // Seat 1 also took 1 combat damage before the triggers.
    expect(triggers(g)).toEqual([1, 2]);
  });

  test.each([
    ['infect', INFECT, 2],
    ['wither', WITHER, 3],
  ])('%s damage to a blocker puts -1/-1 counters', (_, attacker, total) => {
    const g = table((b) =>
      b.seat(0).battlefield(AWBO.name, attacker.name).seat(1).battlefield(WALL.name),
    );
    fight(
      g,
      [{ attacker: attacker.name, target: { player: 1 } }],
      [{ blocker: WALL.name, attacker: attacker.name }],
    );
    expect(triggers(g)).toEqual([total]);
  });

  test("an opponent's counters are not yours", () => {
    const g = table((b) =>
      b.seat(0).battlefield(AWBO.name, WALL.name).seat(1).battlefield(INFECT.name),
    );
    g.advanceTo('precombatMain', { turn: 4 });
    fight(
      g,
      [{ attacker: INFECT.name, target: { player: 0 } }],
      [{ blocker: WALL.name, attacker: INFECT.name }],
    );
    expect(triggers(g)).toEqual([]);
    expect(g.state.objects[g.id(WALL.name)]?.counters?.['-1/-1']).toBe(2);
  });
});

describe('who puts the counters, and how', () => {
  test('a counter as a cost', () => {
    const g = table((b) => b.seat(0).battlefield(AWBO.name, PRICE.name));
    g.act(0).activate(PRICE.name);
    expect(triggers(g)).toEqual([1]);
  });

  test('a loyalty cost that removes counters puts none', () => {
    const minus = made({
      name: 'SYNTHETIC Minus Walker',
      manaCost: '{0}',
      typeLine: 'Legendary Planeswalker — Synthetic',
      oracleText: '−2: You gain 1 life.',
      loyalty: '3',
    });
    let s = scenario({ seats: 2 }).define(AWBO).define(minus);
    for (const n of [0, 1]) s = s.seat(n).library('Plains', 'Plains');
    const g = s
      .seat(0)
      .battlefield(AWBO.name)
      .battlefield(minus.name, { counters: { loyalty: 3 } })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(minus.name);
    expect(triggers(g)).toEqual([]);
  });

  test('moved counters are put on the second creature', () => {
    const g = table((b) =>
      b
        .seat(0)
        .battlefield(AWBO.name, WALL.name)
        .battlefield(BEAR.name, { counters: { '+1/+1': 2, charge: 1 } })
        .hand(MOVE.name),
    );
    g.act(0).cast(MOVE.name, { targets: [BEAR.name, WALL.name], pay: true });
    expect(triggers(g)).toEqual([3]);
  });

  test.each([
    ['your', 0, [1]],
    ["another player's", 1, []],
  ])('Alexios: in %s upkeep the player of that upkeep puts the counter', (_, seat, expected) => {
    let s = scenario({ seats: 3 }).define(AWBO).define(ALEXIOS);
    for (let n = 0; n < 3; n += 1) s = s.seat(n).library('Plains', 'Plains', 'Plains');
    const before = (seat + 2) % 3;
    const g = s
      .seat(0)
      .battlefield(AWBO.name)
      .battlefield(ALEXIOS.name)
      .at('end', { active: before, turn: 3 })
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(seat);
    expect(triggers(g)).toEqual(expected);
  });

  test('Promise of Loyalty: each player puts their own vow counter', () => {
    const g = table((b) =>
      b
        .seat(0)
        .battlefield(AWBO.name, BEAR.name, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
        .hand(PROMISE.name)
        .seat(1)
        .battlefield(WALL.name),
    );
    g.act(0).cast(PROMISE.name, { pay: true });
    expect(triggers(g)).toEqual([1]);
  });

  test.each([
    ['you', 0, [1, 1]],
    ['an opponent', 1, []],
  ])('Shadrix: the target player who is %s puts the counters', (_, chosen, expected) => {
    const g = table((b) =>
      b.seat(0).battlefield(AWBO.name, SHADRIX.name).seat(1).battlefield(BEAR.name, WALL.name),
    );
    g.advanceTo('beginningOfCombat');
    g.choose({ kind: 'chooseModes', modes: [1, 2] });
    g.act(0).chooseTargets({ player: chosen === 0 ? 1 : 0 }, { player: chosen });
    expect(triggers(g)).toEqual(expected);
  });
});

test('it can point at an opposing creature or planeswalker, never at your own or at you', () => {
  const g = table((b) =>
    b
      .seat(0)
      .battlefield(AWBO.name, BEAR.name)
      .hand(GROW.name)
      .seat(1)
      .battlefield(WALL.name)
      .seat(2)
      .battlefield(WALKER.name, { counters: { loyalty: 3 } }),
  );
  g.act(0).cast(GROW.name, { targets: [BEAR.name], pay: true });
  g.passAll();
  const d = g.state.pending;
  if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
  const legal = d.specs[0]?.legal.map((t) => (t.kind === 'player' ? `player ${t.seat}` : t.id));
  expect(legal?.sort()).toEqual(
    [g.id(WALL.name), g.id(WALKER.name), 'player 1', 'player 2'].sort(),
  );
});
