// Library of Leng: its REAL Oracle text (golden.jsonl) through the grammar with no override, played through applyAction, with Waste Not, Containment Construct and Mox Diamond (also real).
// Every other card is SYNTHETIC. Pins: CR 614.1a, 616.1 (an optional replacement, ordered by the player), 701.9 (discard), 701.9c (no characteristics in a hidden zone unshown),
// 118.12 (a cost paid on resolution), 514.1 (cleanup), 702.35a (madness), 903.9b (commander), 401.4 (the owner's order).
import { readFileSync } from 'node:fs';
import type { CardDefinition, SeatId } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function supported(stored: Parameters<typeof importCard>[0], name: string): CardDefinition {
  const imported = importCard(stored, undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return supported(fromGoldenCard(card), name);
}

const made = (name: string, typeLine: string, oracleText: string, manaCost = '{0}') =>
  supported(
    syntheticCard({
      name: `SYNTHETIC ${name}`,
      manaCost,
      typeLine,
      oracleText,
      ...(typeLine.includes('Creature') ? { power: '2', toughness: '2' } : {}),
    }),
    name,
  );
const spell = (name: string, text: string) => made(name, 'Instant', text);
const artifact = (name: string, text: string) => made(name, 'Artifact', text);

const LENG = real('Library of Leng');
const WASTE = real('Waste Not');
const CONSTRUCT = real('Containment Construct');
const MOX = real('Mox Diamond');
const BEAR = made('Bear', 'Creature — Beast', '');
const ROCK = artifact('Rock', '');
const ORE = artifact('Ore', '');
const ROT = spell('Rot', 'Target player discards two cards.');
const STAB = spell('Stab', 'Target player discards a card.');
const RANDOM = spell('Random', 'Target player discards a card at random.');
const ALL = spell('Purge', 'Each player discards their hand.');
const LOOT = spell('Loot', 'Discard a card, then draw a card.');
const RUMMAGE = spell('Rummage', 'You may discard a card. If you do, draw a card.');
const MUST = spell('Flush', 'Discard a card. If you do, draw two cards.');
const THIRST = spell(
  'Thirst',
  'Draw a card. Then discard two cards unless you discard an artifact card.',
);
const ULTIMATUM = artifact(
  'Ultimatum',
  'When ~ enters, each opponent may discard a card. If they don’t, they lose 3 life.',
);
const TRIM = spell(
  'Trim',
  'As an additional cost to cast this spell, discard a card.\nYou gain 1 life.',
);
const CYCLER = made('Cycler', 'Creature — Beast', 'Cycling {0}');
const PEEK = spell(
  'Peek',
  'Target player reveals their hand. You choose a nonland card from it. That player discards that card.',
);
const WATCH = artifact('Watch', 'Whenever you discard a card, you gain 1 life.');
const PUPPY = made('Puppy', 'Creature — Beast', 'Madness {0}');
const LIMIT = artifact('Limit', 'Your maximum hand size is twenty.');

const CARDS = [
  LENG,
  WASTE,
  CONSTRUCT,
  MOX,
  BEAR,
  ROCK,
  ORE,
  ROT,
  STAB,
  RANDOM,
  ALL,
  LOOT,
  RUMMAGE,
  MUST,
  THIRST,
  ULTIMATUM,
  TRIM,
  CYCLER,
  PEEK,
  WATCH,
  PUPPY,
  LIMIT,
];

type Builder = ReturnType<typeof scenario>;

function table(configure: (b: Builder) => Builder, seats = 3): ScenarioGame {
  let s = scenario({ seats });
  for (const card of CARDS) s = s.define(card);
  return configure(s).at('precombatMain', { active: 0, turn: 3 }).build();
}

/** Seat 0 has `spellName` to cast; seat 1 has Library of Leng and `hand`. */
const facing = (spellName: CardDefinition, ...hand: CardDefinition[]) =>
  table((s) => {
    let b = s
      .seat(0)
      .hand(spellName.name)
      .library('Plains', 'Plains')
      .seat(1)
      .battlefield(LENG.name);
    for (const card of hand) b = b.hand(card.name);
    return b.library('Plains', 'Plains').seat(2).library('Plains', 'Plains');
  });

const names = (g: ScenarioGame, ids: readonly string[]) =>
  ids.map((id) => {
    const obj = g.state.objects[id as keyof typeof g.state.objects];
    const instance = obj?.card == null ? undefined : g.state.cards[obj.card];
    const def = instance === undefined ? undefined : g.state.definitions[instance.definition];
    return def?.name ?? obj?.token?.characteristics.name ?? '?';
  });
const zone = (g: ScenarioGame, seat: number, z: 'hand' | 'library' | 'graveyard') =>
  names(g, g.state.seats[seat]?.[z] ?? []);
const question = (g: ScenarioGame) =>
  g.state.pending?.kind === 'chooseCards' && g.state.pending.purpose === 'discardToTop'
    ? g.state.pending
    : null;

function castAt(g: ScenarioGame, caster: SeatId, card: CardDefinition, target?: SeatId) {
  g.act(caster).cast(card.name, {
    pay: true,
    ...(target === undefined ? {} : { targets: [{ player: target }] }),
  });
  g.passAll();
}

describe('the card', () => {
  test('is read in full', () => {
    expect(LENG.faces[0]?.abilities).toEqual([
      { kind: 'static', static: { kind: 'noMaximumHandSize' } },
      { kind: 'static', static: { kind: 'discardToLibraryTop' } },
    ]);
  });
});

describe('a discard an effect causes', () => {
  test('two cards: each may go on top, the first chosen uppermost (CR 401.4)', () => {
    const g = facing(ROT, BEAR, ROCK);
    castAt(g, 0, ROT, 1);
    expect(question(g)).toMatchObject({ seat: 1, min: 0, max: 2, reveal: false });
    g.act(1).chooseCards(ROCK.name, BEAR.name);
    expect(zone(g, 1, 'library')).toEqual([ROCK.name, BEAR.name, 'Plains', 'Plains']);
    expect(zone(g, 1, 'graveyard')).toEqual([]);
    expect(zone(g, 1, 'hand')).toEqual([]);
    g.expect.invariants();
  });

  test('one of the two, and declining both', () => {
    const one = facing(ROT, BEAR, ROCK);
    castAt(one, 0, ROT, 1);
    one.act(1).chooseCards(BEAR.name);
    expect(zone(one, 1, 'library')).toEqual([BEAR.name, 'Plains', 'Plains']);
    expect(zone(one, 1, 'graveyard')).toEqual([ROCK.name]);
    const none = facing(ROT, BEAR, ROCK);
    castAt(none, 0, ROT, 1);
    none.act(1).chooseCards();
    expect(zone(none, 1, 'graveyard').sort()).toEqual([BEAR.name, ROCK.name].sort());
  });

  test('random: the card is chosen first and its owner sees it before deciding', () => {
    const g = facing(RANDOM, BEAR, ROCK);
    castAt(g, 0, RANDOM, 1);
    const d = question(g);
    expect(d?.legal).toHaveLength(1);
    const [picked] = names(g, d?.legal ?? []);
    g.act(1).chooseCards(picked as string);
    expect(zone(g, 1, 'library')[0]).toBe(picked);
    expect(zone(g, 1, 'hand')).toHaveLength(1);
  });

  test('"each player discards their hand": only the player with the Library is asked', () => {
    const g = table((s) =>
      s
        .seat(0)
        .hand(ALL.name)
        .hand(BEAR.name)
        .seat(1)
        .battlefield(LENG.name)
        .hand(ROCK.name)
        .seat(2)
        .hand(ORE.name),
    );
    castAt(g, 0, ALL);
    expect(question(g)?.seat).toBe(1);
    g.act(1).chooseCards(ROCK.name);
    expect(zone(g, 1, 'library')).toEqual([ROCK.name]);
    expect(zone(g, 0, 'graveyard')).toContain(BEAR.name);
    expect(zone(g, 2, 'graveyard')).toEqual([ORE.name]);
  });

  test('discard then draw: the card put on top is drawn again', () => {
    const g = table((s) =>
      s.seat(0).hand(LOOT.name).hand(BEAR.name).battlefield(LENG.name).library('Plains'),
    );
    castAt(g, 0, LOOT);
    g.act(0).chooseCards(BEAR.name);
    expect(zone(g, 0, 'hand')).toEqual([BEAR.name]);
    expect(zone(g, 0, 'library')).toEqual(['Plains']);
  });
});

describe('a cost is not an effect', () => {
  const holder = (card: CardDefinition, ...hand: CardDefinition[]) =>
    table((s) => {
      let b = s.seat(0).battlefield(LENG.name).hand(card.name);
      for (const c of hand) b = b.hand(c.name);
      return b.library('Plains', 'Plains', 'Plains');
    });

  test('an additional cost of a spell (CR 601.2h)', () => {
    const g = holder(TRIM, BEAR);
    castAt(g, 0, TRIM);
    expect(question(g)).toBeNull();
    expect(zone(g, 0, 'graveyard')).toContain(BEAR.name);
  });

  test('cycling (CR 702.29a)', () => {
    const g = holder(CYCLER);
    g.act(0).activate(CYCLER.name, { pay: true });
    g.passAll();
    expect(question(g)).toBeNull();
    expect(zone(g, 0, 'graveyard')).toEqual([CYCLER.name]);
  });

  test.each([
    ['may discard, if you do', RUMMAGE, true],
    ['discard, if you do', MUST, false],
  ])('%s is a cost as it resolves (CR 118.12)', (_name, card, may) => {
    const g = holder(card, BEAR);
    castAt(g, 0, card);
    if (may) g.act(0).accept();
    expect(question(g)).toBeNull();
    expect(zone(g, 0, 'graveyard')).toContain(BEAR.name);
    expect(zone(g, 0, 'hand')).toContain('Plains');
  });

  test('"each opponent may discard a card. If they don’t, ..." (CR 118.12)', () => {
    const g = table((s) =>
      s.seat(0).hand(ULTIMATUM.name).seat(1).battlefield(LENG.name).hand(BEAR.name).seat(2),
    );
    castAt(g, 0, ULTIMATUM);
    g.act(1).accept();
    g.passAll();
    expect(question(g)).toBeNull();
    expect(zone(g, 1, 'graveyard')).toEqual([BEAR.name]);
  });

  test('"discard two unless you discard an artifact": the artifact alone is the cost, two cards are the effect (CR 118.12a)', () => {
    const alone = holder(THIRST, ROCK, BEAR);
    castAt(alone, 0, THIRST);
    alone.act(0).chooseCards(ROCK.name);
    expect(question(alone)).toBeNull();
    expect(zone(alone, 0, 'graveyard')).toContain(ROCK.name);
    const two = holder(THIRST, ROCK, BEAR);
    castAt(two, 0, THIRST);
    two.act(0).chooseCards(ROCK.name, BEAR.name);
    expect(question(two)?.max).toBe(2);
  });

  test('the cleanup discard is no effect (CR 514.1)', () => {
    // A later "maximum hand size is twenty" overrides Leng's "no maximum" (CR 613.11), so the cleanup step discards.
    const g = table((s) => {
      let b = s.seat(0).battlefield(LENG.name).battlefield(LIMIT.name);
      b = b.hand(BEAR.name, { count: 21 }).library('Plains', 'Plains');
      return b.seat(1).library('Plains', 'Plains');
    }, 2);
    g.advanceTo('cleanup');
    expect(g.state.pending?.kind).toBe('discard');
    g.act(0).chooseCards(`${BEAR.name}[0]`);
    expect(question(g)).toBeNull();
    expect(zone(g, 0, 'graveyard')).toEqual([BEAR.name]);
  });

  test('no maximum hand size', () => {
    const g = table(
      (s) =>
        s
          .seat(0)
          .battlefield(LENG.name)
          .hand(BEAR.name, { count: 9 })
          .library('Plains')
          .seat(1)
          .library('Plains', 'Plains'),
      2,
    );
    g.advanceTo('upkeep', { turn: 4 });
    expect(zone(g, 0, 'hand')).toHaveLength(9);
  });
});

describe('madness (CR 616.1, 702.35a)', () => {
  test('the player chooses the library instead of exile', () => {
    const g = facing(STAB, PUPPY);
    castAt(g, 0, STAB, 1);
    g.act(1).chooseCards(PUPPY.name);
    g.passAll();
    expect(zone(g, 1, 'library')[0]).toBe(PUPPY.name);
    expect(g.state.exile).toHaveLength(0);
    expect(g.state.stack).toHaveLength(0);
  });

  test('declining leaves madness to apply', () => {
    const g = facing(STAB, PUPPY);
    castAt(g, 0, STAB, 1);
    g.act(1).chooseCards();
    expect(names(g, g.state.exile)).toEqual([PUPPY.name]);
  });
});

describe('what triggers', () => {
  const run = (choose: boolean) => {
    const g = table((s) =>
      s
        .seat(0)
        .hand(STAB.name)
        .battlefield(WASTE.name)
        .library('Plains', 'Plains')
        .seat(1)
        .battlefield(LENG.name)
        .battlefield(WATCH.name)
        .battlefield(CONSTRUCT.name)
        .hand(BEAR.name)
        .library('Plains', 'Plains'),
    );
    castAt(g, 0, STAB, 1);
    if (choose) g.act(1).chooseCards(BEAR.name);
    else g.act(1).chooseCards();
    return g;
  };
  const zombies = (g: ScenarioGame) =>
    names(g, g.state.battlefield).filter((n) => n.includes('Zombie')).length;
  const resolve = (g: ScenarioGame) => {
    for (let i = 0; i < 20; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'orderTriggers')
        g.act(d.seat).try.action({ kind: 'orderTriggers', order: d.triggers.map((_t, at) => at) });
      else if (d?.kind === 'confirmOptional') g.act(d.seat).accept();
      else if (g.state.stack.length > 0) g.passAll();
      else return;
    }
  };

  test('declined: a creature card was discarded, and it can be exiled from the graveyard', () => {
    const g = run(false);
    resolve(g);
    expect(zombies(g)).toBe(1);
    expect(g.state.seats[1]?.life).toBe(41);
    expect(names(g, g.state.exile)).toEqual([BEAR.name]);
  });

  test('on top unshown: "whenever you discard a card" still triggers, a card of a kind and "that card" find nothing (CR 701.9c, 400.7j)', () => {
    const g = run(true);
    resolve(g);
    expect(zombies(g)).toBe(0);
    expect(g.state.seats[1]?.life).toBe(41);
    expect(g.state.exile).toHaveLength(0);
    expect(zone(g, 1, 'library')[0]).toBe(BEAR.name);
  });

  test('on top from a revealed hand: its characteristics are defined (CR 701.9c)', () => {
    const g = table((s) =>
      s
        .seat(0)
        .hand(PEEK.name)
        .battlefield(WASTE.name)
        .seat(1)
        .battlefield(LENG.name)
        .hand(BEAR.name)
        .library('Plains'),
    );
    castAt(g, 0, PEEK, 1);
    if (g.state.pending?.kind === 'chooseCards' && !question(g)) g.act(0).chooseCards(BEAR.name);
    g.act(1).chooseCards(BEAR.name);
    resolve(g);
    expect(zombies(g)).toBe(1);
    expect(zone(g, 1, 'library')[0]).toBe(BEAR.name);
  });
});

describe('a commander (CR 903.9b)', () => {
  const run = (toCommand: boolean) => {
    const g = table((s) =>
      s
        .seat(0)
        .hand(STAB.name)
        .seat(1)
        .battlefield(LENG.name)
        .hand(BEAR.name, { commander: true })
        .library('Plains'),
    );
    castAt(g, 0, STAB, 1);
    g.act(1).chooseCards(BEAR.name);
    expect(g.state.pending?.kind).toBe('commanderZone');
    g.act(1).try.action({ kind: toCommand ? 'moveToCommandZone' : 'declineCommandZone' });
    return g;
  };

  test('may go to the command zone instead of the library', () => {
    const g = run(true);
    expect(names(g, g.state.seats[1]?.command ?? [])).toContain(BEAR.name);
    expect(zone(g, 1, 'library')).toEqual(['Plains']);
    g.expect.invariants();
  });

  test('or stay on top of the library', () => {
    const g = run(false);
    expect(zone(g, 1, 'library')).toEqual([BEAR.name, 'Plains']);
    g.expect.invariants();
  });
});

describe('Mox Diamond: its discard is an effect', () => {
  test('the land may go on top, and the Mox still enters', () => {
    const g = table((s) =>
      s.seat(0).hand(MOX.name).hand('Plains').battlefield(LENG.name).library('Forest').seat(1),
    );
    g.act(0).cast(MOX.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('Plains');
    expect(question(g)?.seat).toBe(0);
    g.act(0).chooseCards('Plains');
    expect(zone(g, 0, 'library')).toEqual(['Plains', 'Forest']);
    expect(names(g, g.state.battlefield)).toContain(MOX.name);
    g.expect.invariants();
  });
});
