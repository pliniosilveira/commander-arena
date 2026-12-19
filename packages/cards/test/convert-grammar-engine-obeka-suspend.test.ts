// Jhoira of the Ghitu, Inevitable Betrayal and As Foretold (Obeka deck, issue 1130): the REAL Oracle text of the golden corpus goes through the grammar with no override and is played
// through applyAction. The other cards are SYNTHETIC.
// Pins: CR 118.3 and 602.2b (a card exiled from the hand as the cost of an activated ability, chosen as it is activated; "the exiled card" is that card in exile, CR 400.7), CR 122.1 and
// 702.62a-b (time counters on a card in exile that gains suspend: it is suspended; a creature cast by suspend has haste), CR 701.23 and 701.24 (a search of another player's library by the
// controller of the effect, the card found put onto the battlefield under that controller's control, CR 110.2a; then that library's owner shuffles; a search for a card of a stated quality may
// find nothing, CR 701.23b), CR 202.1b and 118.6 (a card with no mana cost cannot be cast by paying it), CR 118.9 and 601.2b (an alternative cost, once each turn for each permanent that
// gives it; with {X} in the mana cost X is 0, CR 107.3).
import { readFileSync } from 'node:fs';
import { type CardDefinition, getView } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The REAL card of the golden corpus, imported through the grammar only, and required to be supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const JHOIRA = real('Jhoira of the Ghitu');
const BETRAYAL = real('Inevitable Betrayal');
const FORETOLD = real('As Foretold');
const BEAST = parsed('SYNTHETIC Obeka Beast', 'Creature — Beast', '', {
  manaCost: '{2}{G}',
  colors: ['G'],
  power: '3',
  toughness: '3',
});
const OTHER_BEAST = parsed('SYNTHETIC Obeka Other Beast', 'Creature — Beast', '', {
  manaCost: '{1}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});
const SUSPENDER = parsed('SYNTHETIC Obeka Suspender', 'Creature — Beast', 'Suspend 2—{G}', {
  manaCost: '{2}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});
const GAIN = parsed('SYNTHETIC Obeka Gain', 'Sorcery', 'You gain 3 life.', {
  manaCost: '{1}{W}',
  colors: ['W'],
});
const BIG_GAIN = parsed('SYNTHETIC Obeka Big Gain', 'Sorcery', 'You gain 5 life.', {
  manaCost: '{2}{W}',
  colors: ['W'],
});
const X_GAIN = parsed('SYNTHETIC Obeka X Gain', 'Sorcery', 'You gain X life.', {
  manaCost: '{X}{W}',
  colors: ['W'],
});
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

type Builder = ReturnType<typeof scenario>;

const define = (b: Builder): Builder =>
  [JHOIRA, BETRAYAL, FORETOLD, BEAST, OTHER_BEAST, SUSPENDER, GAIN, BIG_GAIN, X_GAIN].reduce(
    (acc, card) => acc.define(card),
    b,
  );

/** A game of `seats` seats where seat 0 is set up by `mine`, every other seat has `theirs` as its library. */
function game(
  mine: (b: Builder) => Builder,
  options: { readonly seats?: 2 | 3 | 4; readonly theirs?: readonly string[] } = {},
): ScenarioGame {
  const seats = options.seats ?? 2;
  let b = mine(define(scenario({ seats })).seat(0).life(20)).library(...FILLER);
  for (let seat = 1; seat < seats; seat += 1) {
    b = b
      .seat(seat as 1 | 2 | 3)
      .life(20)
      .library(...(options.theirs ?? FILLER));
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

const exiledNamed = (g: ScenarioGame, name: string) => {
  const found = g.find({ name, zone: 'exile' });
  if (found.length !== 1) throw new Error(`expected one ${name} in exile, found ${found.length}`);
  return found[0] as NonNullable<(typeof found)[number]>;
};

/** Goes to the next upkeep of seat 0, the other seats' turns in between. */
const toMyUpkeep = (g: ScenarioGame, seats = 2): void => {
  for (let i = 0; i < seats; i += 1) g.advanceTo('upkeep', { turn: 'next' });
};

describe('Jhoira of the Ghitu', () => {
  const jhoira = (hand: readonly string[]) =>
    game((b) =>
      b
        .battlefield(JHOIRA.name)
        .battlefield('Island', { count: 2 })
        .battlefield('Mountain', { count: 2 })
        .hand(...hand),
    );

  test('pays {2}, exiles the one nonland card of the hand, and it gets four time counters and suspend', () => {
    const g = jhoira([BEAST.name, 'Plains']);
    g.act(0).activate(JHOIRA.name, { pay: true });
    g.expect.zone(BEAST.name, 'exile', { seat: 0 });
    g.expect.zone('Plains', 'hand', { seat: 0 });
    g.passAll();
    g.expect.invariants();
    const beast = exiledNamed(g, BEAST.name);
    expect(beast.counters.time).toBe(4);
    expect(getView(g.state, 1).exile.find((o) => o.id === beast.id)?.keywords).toContain('suspend');
    toMyUpkeep(g);
    g.expect.stack([`${BEAST.name} (ability)`]);
    g.passAll();
    expect(exiledNamed(g, BEAST.name).counters.time).toBe(3);
  });

  test('with two nonland cards in the hand the player chooses which one is exiled', () => {
    const g = jhoira([BEAST.name, GAIN.name]);
    g.act(0).activate(JHOIRA.name, { pay: true });
    expect(g.state.pending).toMatchObject({ kind: 'chooseCards', purpose: 'exile', forCost: true });
    g.act(0).chooseCards(GAIN.name);
    g.expect.zone(GAIN.name, 'exile', { seat: 0 });
    g.expect.zone(BEAST.name, 'hand', { seat: 0 });
    g.passAll();
    expect(exiledNamed(g, GAIN.name).counters.time).toBe(4);
  });

  test('a land card cannot be exiled for it: with lands alone in the hand it cannot be activated', () => {
    const g = jhoira(['Plains', 'Island']);
    g.expect.illegal(0, { activate: JHOIRA.name });
  });

  test('the creature cast when the last counter comes off has haste', () => {
    const g = jhoira([BEAST.name]);
    g.act(0).activate(JHOIRA.name, { pay: true });
    g.passAll();
    for (let i = 0; i < 4; i += 1) {
      toMyUpkeep(g);
      g.passAll();
    }
    // The last counter came off: the cast ability is on the stack.
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.passAll();
    g.expect.invariants();
    g.expect.zone(BEAST.name, 'battlefield', { seat: 0 });
    expect(getView(g.state, 0).battlefield.find((o) => o.name === BEAST.name)?.keywords).toContain(
      'haste',
    );
  });

  test('a card that already has suspend gets four counters, and ticks once each upkeep', () => {
    const g = jhoira([SUSPENDER.name]);
    g.act(0).activate(JHOIRA.name, { pay: true });
    g.passAll();
    expect(exiledNamed(g, SUSPENDER.name).counters.time).toBe(4);
    toMyUpkeep(g);
    expect(g.state.stack).toHaveLength(1);
  });
});

describe('Inevitable Betrayal', () => {
  test('it has no mana cost: it cannot be cast from the hand, but it can be suspended for {1}{U}{U}', () => {
    const g = game((b) => b.battlefield('Island', { count: 3 }).hand(BETRAYAL.name));
    g.expect.illegal(0, { cast: BETRAYAL.name });
    g.act(0).suspend(BETRAYAL.name, { pay: true });
    expect(exiledNamed(g, BETRAYAL.name).counters.time).toBe(3);
  });

  test('cast by suspend, it puts a creature card of the target opponent onto the battlefield under your control; that player shuffles', () => {
    // At the bottom: the opponents draw from the top while the card is suspended.
    const theirs = [...FILLER, BEAST.name];
    const g = game((b) => b.battlefield('Island', { count: 3 }).hand(BETRAYAL.name), {
      seats: 3,
      theirs,
    });
    g.act(0).suspend(BETRAYAL.name, { pay: true });
    for (let i = 0; i < 3; i += 1) {
      toMyUpkeep(g, 3);
      g.passAll();
    }
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    // CR 601.2c: the target is chosen as the spell is cast.
    expect(g.state.pending).toMatchObject({ kind: 'targets' });
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'chooseCards', purpose: 'search', seat: 0 });
    g.act(0).chooseCards({ name: BEAST.name, seat: 2 });
    g.expect.invariants();
    const beast = getView(g.state, 0).battlefield.find((o) => o.name === BEAST.name);
    expect(beast?.owner).toBe(2);
    expect(beast?.controller).toBe(0);
    // Seat 1, not targeted, still has its creature card.
    expect(g.find({ name: BEAST.name, zone: 'library', seat: 1 })).toHaveLength(1);
    expect(g.events.some((e) => e.kind === 'libraryShuffled' && e.seat === 2)).toBe(true);
    expect(g.events.some((e) => e.kind === 'libraryShuffled' && e.seat === 1)).toBe(false);
  });
});

describe('As Foretold', () => {
  const foretold = (time: number, hand: readonly string[], count = 1) =>
    game((b) =>
      b
        .battlefield(FORETOLD.name, { counters: { time }, count })
        .battlefield('Plains', { count: 4 })
        .hand(...hand),
    );

  test('at the beginning of your upkeep it gets a time counter', () => {
    const g = foretold(0, []);
    toMyUpkeep(g);
    g.passAll();
    g.expect.counters(FORETOLD.name, { time: 1 });
  });

  test('once each turn, a spell with mana value up to its time counters is cast for {0}', () => {
    const g = foretold(2, [GAIN.name, OTHER_BEAST.name]);
    g.act(0).cast(GAIN.name, { alternative: 'energyGrant' });
    g.passAll();
    g.expect.life(0, 23);
    // No land was tapped.
    expect(g.find({ name: 'Plains', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(0);
    // The use of this turn is gone.
    g.expect.illegal(0, { cast: OTHER_BEAST.name, alternative: 'energyGrant' });
    g.expect.invariants();
  });

  test('a spell with a greater mana value is not cast that way', () => {
    const g = foretold(2, [BIG_GAIN.name]);
    g.expect.illegal(0, { cast: BIG_GAIN.name, alternative: 'energyGrant' });
  });

  test('two of them give two uses in a turn', () => {
    const g = foretold(2, [GAIN.name, OTHER_BEAST.name], 2);
    g.act(0).cast(GAIN.name, { alternative: 'energyGrant' });
    g.passAll();
    g.act(0).cast(OTHER_BEAST.name, { alternative: 'energyGrant' });
    g.passAll();
    g.expect.zone(OTHER_BEAST.name, 'battlefield', { seat: 0 });
  });

  test('X is 0 in a spell cast for {0}', () => {
    const g = foretold(1, [X_GAIN.name]);
    g.act(0).cast(X_GAIN.name, { alternative: 'energyGrant' });
    g.passAll();
    g.expect.life(0, 20);
    g.expect.zone(X_GAIN.name, 'graveyard', { seat: 0 });
  });

  test('a card with no mana cost has mana value 0: Inevitable Betrayal is cast with no time counter', () => {
    const g = game((b) => b.battlefield(FORETOLD.name).hand(BETRAYAL.name), {
      theirs: [BEAST.name, ...FILLER],
    });
    g.act(0).cast(BETRAYAL.name, { alternative: 'energyGrant', targets: [{ player: 1 }] });
    g.passAll();
    g.act(0).chooseCards({ name: BEAST.name, seat: 1 });
    const beast = getView(g.state, 0).battlefield.find((o) => o.name === BEAST.name);
    expect(beast?.controller).toBe(0);
    expect(beast?.owner).toBe(1);
  });

  test('a search for a creature card may find nothing', () => {
    const g = game((b) => b.battlefield(FORETOLD.name).hand(BETRAYAL.name), {
      theirs: [BEAST.name, ...FILLER],
    });
    g.act(0).cast(BETRAYAL.name, { alternative: 'energyGrant', targets: [{ player: 1 }] });
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'chooseCards', min: 0 });
    g.act(0).chooseCards();
    g.expect.zone(BEAST.name, 'library', { seat: 1 });
    g.expect.invariants();
  });
});
