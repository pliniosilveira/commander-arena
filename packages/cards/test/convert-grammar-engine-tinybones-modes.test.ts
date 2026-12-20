// Let's Play a Game, Mind Rake, The Raven Man and the end step line of Tinybones, Trinket Thief (Tinybones deck support, issue 1139): the REAL Oracle text of the golden corpus goes
// through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction. Support is proven per rule and primitive: the modal `maxIf` of
// Delirium (`modal.choose-more-instead` with `condition.card-types-among`, CR 700.2, 700.2a, 205.2a), overload on a player slot (CR 702.96a) and the intervening "if" of a discard this
// turn (`condition.a-player-discarded-this-turn`, the engine's `aPlayerDiscardedThisTurn`, CR 701.9, 603.4). Names of other cards start with "SYNTHETIC".
//
// Rulings (Scryfall, as the issue carried them): Mind Rake overloaded affects all players, its caster too, and has no target; The Raven Man triggers at each player's end step once however
// many cards and players discarded, its controller's own discard included; Tinybones draws one card and loses 1 life however many opponents discarded. Let's Play a Game has none.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only. */
function imported(name: string) {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
}

/** The real card, which must read as supported. */
function real(name: string): CardDefinition {
  const r = imported(name);
  expect(r.support.unparsed, name).toEqual([]);
  expect(r.support.reasons, name).toEqual([]);
  expect(r.support.status, name).toBe('supported');
  return r.definition;
}

const GAME = real("Let's Play a Game");
const RAKE = real('Mind Rake');
const RAVEN = real('The Raven Man');
// The end step line of Tinybones, Trinket Thief, alone: the card's other line is read by another change, so the card itself is not supported yet.
const TINYBONES_LINE =
  'At the beginning of each end step, if an opponent discarded a card this turn, you draw a card and you lose 1 life.';
const TINY = parsed('SYNTHETIC Trinket Skeleton', 'Creature — Skeleton', TINYBONES_LINE, {
  manaCost: '{1}{B}',
  power: '1',
  toughness: '2',
});

const FILLER = Array.from({ length: 10 }, () => 'Island');

describe('the cards read as the real Oracle text says', () => {
  test.each([GAME, RAKE, RAVEN, TINY])('$name: valid', (definition) => {
    expect(validateCard(definition)).toEqual([]);
  });

  test("Let's Play a Game: one mode, or one or more with four card types among cards in your graveyard", () => {
    const spell = GAME.faces[0]?.spell;
    expect(spell?.modes).toHaveLength(3);
    expect(spell?.chooseModes).toEqual({
      min: 1,
      max: 1,
      maxIf: {
        max: 3,
        condition: {
          kind: 'amountIs',
          amount: { kind: 'cardTypesAmong', filter: { zone: 'graveyard', controller: 'you' } },
          compare: { cmp: 'atLeast', value: 4 },
        },
      },
    });
  });

  test('Mind Rake: target player discards two cards, with an overload cost', () => {
    const face = RAKE.faces[0];
    expect(face?.spell).toEqual({
      targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
      effect: { kind: 'discard', player: { kind: 'target', id: 't1' }, count: 2 },
    });
    expect(face?.alternativeCosts).toEqual([
      { kind: 'overload', cost: [{ kind: 'mana', symbols: ['1', 'B'] }] },
    ]);
  });

  test('The Raven Man and Tinybones: the intervening "if" of a discard this turn', () => {
    expect(RAVEN.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'endStep', whose: 'each' },
      interveningIf: { kind: 'aPlayerDiscardedThisTurn' },
    });
    expect(TINY.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'endStep', whose: 'each' },
      interveningIf: { kind: 'aPlayerDiscardedThisTurn', opponent: true },
    });
  });

  test('the real Tinybones, Trinket Thief reads its end step line the same way', () => {
    const r = imported('Tinybones, Trinket Thief');
    expect(r.support.unparsed.map((u) => u.text)).not.toContain(TINYBONES_LINE);
    expect(r.definition.faces[0]?.abilities[0]).toEqual(TINY.faces[0]?.abilities[0]);
  });
});

describe("Let's Play a Game", () => {
  /** Seat 0 has the given cards in the graveyard; the opponents have a 1/1 creature and two cards in hand each. */
  const board = (graveyard: readonly string[]) => {
    let b = scenario({ seats: 3 })
      .define(GAME)
      .seat(0)
      .library(...FILLER)
      .hand(GAME.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Grizzly Bears');
    for (const name of graveyard) b = b.graveyard(name);
    return b
      .seat(1)
      .library(...FILLER)
      .hand('Mountain', 'Island')
      .battlefield('Llanowar Elves')
      .seat(2)
      .library(...FILLER)
      .hand('Plains', 'Forest')
      .battlefield('Llanowar Elves')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  };
  const THREE_TYPES = ['Forest', 'Lightning Bolt', 'Raging Goblin'];
  const FOUR_TYPES = [...THREE_TYPES, 'Sol Ring'];

  test('with three card types in the graveyard only one mode may be chosen', () => {
    const g = board(THREE_TYPES);
    g.act(0).cast(GAME.name);
    const d = g.state.pending;
    if (d?.kind !== 'chooseModes') throw new Error('expected a mode choice');
    expect(d.sets).toEqual([[0], [1], [2]]);
  });

  test('four card types (Delirium) allow one or more modes; a card type counts once however many cards have it', () => {
    const g = board([...FOUR_TYPES, 'Forest', 'Forest']);
    g.act(0).cast(GAME.name);
    const d = g.state.pending;
    if (d?.kind !== 'chooseModes') throw new Error('expected a mode choice');
    expect(d.sets).toEqual([[0], [1], [2], [0, 1], [0, 2], [1, 2], [0, 1, 2]]);
  });

  test('four cards of three types are not Delirium', () => {
    const g = board([...THREE_TYPES, 'Forest']);
    g.act(0).cast(GAME.name);
    const d = g.state.pending;
    if (d?.kind !== 'chooseModes') throw new Error('expected a mode choice');
    expect(d.sets.every((s) => s.length === 1)).toBe(true);
  });

  test('all three modes against two opponents: their creatures shrink, each discards two, each loses 3 and the caster gains 3 once', () => {
    const g = board(FOUR_TYPES);
    g.act(0).cast(GAME.name).modes(0, 1, 2).pay();
    g.passAll();
    // The -1/-1 is for the opponents' creatures only: the caster's Grizzly Bears is untouched.
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.pt('Grizzly Bears', 2, 2);
    expect(g.find({ name: 'Llanowar Elves', zone: 'battlefield' })).toHaveLength(0);
    g.expect.handSize(1, 0);
    g.expect.handSize(2, 0);
    g.expect.life(1, 37);
    g.expect.life(2, 37);
    g.expect.life(0, 43);
  });

  test('one mode: only that mode happens', () => {
    const g = board(THREE_TYPES);
    g.act(0).cast(GAME.name).modes(2).pay();
    g.passAll();
    g.expect.handSize(1, 2);
    expect(g.find({ name: 'Llanowar Elves', zone: 'battlefield' })).toHaveLength(2);
    g.expect.life(1, 37);
    g.expect.life(2, 37);
    g.expect.life(0, 43);
  });
});

describe('Mind Rake', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(RAKE)
      .seat(0)
      .library(...FILLER)
      .hand(RAKE.name, 'Plains', 'Forest')
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .seat(1)
      .library(...FILLER)
      .hand('Mountain', 'Island')
      .seat(2)
      .library(...FILLER)
      .hand('Plains', 'Forest', 'Island')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('cast for its mana cost, the target player discards two cards of their choice', () => {
    const g = board();
    g.act(0).cast(RAKE.name, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.pending('chooseCards', 2);
    g.act(2).chooseCards('Plains', 'Island');
    g.expect.handSize(2, 1);
    g.expect.handSize(0, 2);
    g.expect.handSize(1, 2);
  });

  test('overloaded for {1}{B}, each player discards two cards, the caster included, and no target is chosen', () => {
    const g = board();
    g.act(0).cast(RAKE.name, { alternative: 'overload', pay: true });
    g.passAll();
    // Seats 0 and 1 hold exactly two cards and discard them with no choice; seat 2 chooses two of three.
    if (g.state.pending?.kind === 'chooseCards') g.act(2).chooseCards('Plains', 'Forest');
    g.expect.handSize(0, 0);
    g.expect.handSize(1, 0);
    g.expect.handSize(2, 1);
    g.expect.zone('Island', 'hand', { seat: 2 });
    // Only two lands were tapped: the overload cost, not the mana cost.
    expect(
      g.find({ name: 'Swamp', zone: 'battlefield', seat: 0 }).filter((o) => !o.tapped),
    ).toHaveLength(1);
  });
});

describe('The Raven Man and the end step line of Tinybones', () => {
  const STRIP = parsed('SYNTHETIC Strip', 'Sorcery', 'Target player discards a card.', {
    manaCost: '{B}',
  });
  /** Seat 0 controls `watcher`; every seat holds a card to discard. */
  const board = (watcher: CardDefinition) =>
    scenario({ seats: 3 })
      .define(watcher)
      .define(STRIP)
      .seat(0)
      .library(...FILLER)
      .hand(STRIP.name, STRIP.name, 'Plains')
      .battlefield(watcher.name, 'Swamp', 'Swamp')
      .seat(1)
      .library(...FILLER)
      .hand('Mountain')
      .seat(2)
      .library(...FILLER)
      .hand('Forest')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  const strip = (g: ReturnType<typeof board>, victim: number) => {
    g.act(0).cast(`${STRIP.name}[0]`, { targets: [{ player: victim }], pay: true });
    g.passAll();
    if (g.state.pending?.kind === 'chooseCards') g.act(victim).chooseCards('Plains');
  };
  const birds = (g: ReturnType<typeof board>) =>
    g.find({ name: 'Bird', zone: 'battlefield', seat: 0 }).length;

  test('The Raven Man: no discard, no Bird', () => {
    const g = board(RAVEN);
    g.advanceTo('end');
    g.passAll();
    expect(birds(g)).toBe(0);
  });

  test("The Raven Man: its controller's own discard is enough", () => {
    const g = board(RAVEN);
    strip(g, 0);
    g.advanceTo('end');
    g.passAll();
    expect(birds(g)).toBe(1);
  });

  test('The Raven Man: two players discarding make one Bird, a 1/1 flyer that cannot block; the next turn makes none', () => {
    const g = board(RAVEN);
    strip(g, 1);
    strip(g, 2);
    g.advanceTo('end');
    g.passAll();
    expect(birds(g)).toBe(1);
    g.expect.pt('Bird', 1, 1);
    g.advanceTo('end', { turn: 'next' });
    g.passAll();
    expect(birds(g)).toBe(1);
  });

  test("Tinybones: its controller's own discard does not count", () => {
    const g = board(TINY);
    strip(g, 0);
    g.advanceTo('end');
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.life(0, 40);
  });

  test('Tinybones: two opponents discarding draw one card and lose 1 life, once', () => {
    const g = board(TINY);
    strip(g, 1);
    strip(g, 2);
    g.advanceTo('end');
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.life(0, 39);
  });
});
