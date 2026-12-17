// "Until your next turn, whenever a creature deals combat damage to ~, destroy that creature." (Vraska the Unseen; CR 120.3, 603.2, 113.7a, 611.2a, 500.1): a `grantAbility` to the planeswalker
// until your next turn of a `dealtDamage` trigger whose source is filtered (`by`) and which the body reads as `triggerSources` ("that creature"). Pins: each creature that deals combat damage to
// the planeswalker is destroyed, whoever controls it (three seats); damage to a player, damage that is not combat damage and damage of a noncreature source do not trigger it; the grant
// ends as the next turn of its controller begins; two grants at once destroy a creature once. Cards are SYNTHETIC and defined in this file; the other cards are real fixtures.
import { describe, expect, test } from 'vitest';
import type { Ability, Effect } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { loyaltyAbility } from '../src/cards/fixtures/synthetic-planeswalkers';
import { validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const WALKER = 'SYNTHETIC Watchful Walker'; // {3}{B}{G} loyalty 5: +1: until your next turn, whenever a creature deals combat damage to ~, destroy that creature
const DOUBLE = 'SYNTHETIC Doubly Watchful Walker'; // the same +1 twice in one ability
const BEARS = 'Grizzly Bears'; // 2/2
const SPIDER = 'Giant Spider'; // 2/4 reach
const PICKY = 'SYNTHETIC Picky Walker'; // the same +1, but only a Bear that deals the damage is destroyed
const ARCHER = 'SYNTHETIC Reaching Archer'; // 3/4, {T}: deals 1 damage to any target
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const WATCH: Ability = {
  kind: 'triggered',
  trigger: {
    kind: 'dealtDamage',
    what: { kind: 'this' },
    combat: true,
    by: { types: ['creature'] },
  },
  effect: { kind: 'destroy', objects: { kind: 'triggerSources' } },
};

const grant: Effect = {
  kind: 'grantAbility',
  objects: { kind: 'this' },
  abilities: [WATCH],
  duration: 'untilYourNextTurn',
};

const text =
  '+1: Until your next turn, whenever a creature deals combat damage to this planeswalker, destroy that creature.';
const walker = singleFace({
  name: WALKER,
  manaCost: ['3', 'B', 'G'],
  supertypes: ['legendary'],
  types: ['planeswalker'],
  subtypes: ['Dack'],
  colors: ['B', 'G'],
  colorIdentity: ['B', 'G'],
  loyalty: 5,
  oracleText: text,
  abilities: [loyaltyAbility(1, grant)],
});
const doubleWalker = singleFace({
  name: DOUBLE,
  manaCost: ['3', 'B', 'G'],
  supertypes: ['legendary'],
  types: ['planeswalker'],
  subtypes: ['Dack'],
  colors: ['B', 'G'],
  colorIdentity: ['B', 'G'],
  loyalty: 5,
  oracleText: text,
  abilities: [loyaltyAbility(1, { kind: 'sequence', effects: [grant, grant] })],
});

const pickyWalker = singleFace({
  name: PICKY,
  manaCost: ['3', 'B', 'G'],
  supertypes: ['legendary'],
  types: ['planeswalker'],
  subtypes: ['Dack'],
  colors: ['B', 'G'],
  colorIdentity: ['B', 'G'],
  loyalty: 5,
  oracleText: text,
  abilities: [
    loyaltyAbility(1, {
      ...grant,
      abilities: [
        {
          ...WATCH,
          trigger: {
            kind: 'dealtDamage',
            what: { kind: 'this' },
            combat: true,
            by: { types: ['creature'], subtypes: ['Bear'] },
          },
        },
      ],
    }),
  ],
});

/** Seat 0 controls the walker, seat 1 the Bears and the Archer (and the Spider when `both`), seat 2 the Spider; seat 0 in its precombat main phase of turn 3. */
function game(card = WALKER, options: { both?: boolean } = {}): ScenarioGame {
  return scenario({ seats: 3 })
    .define(walker)
    .define(doubleWalker)
    .define(pickyWalker)
    .seat(0)
    .life(20)
    .library(...FILLER)
    .battlefield(card)
    .seat(1)
    .life(20)
    .library(...FILLER)
    .battlefield(BEARS, ARCHER, ...(options.both === true ? [SPIDER] : []))
    .seat(2)
    .life(20)
    .library(...FILLER)
    .battlefield(...(options.both === true ? [] : [SPIDER]))
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

/** Seat 0 uses the +1 and passes the turn; the game is in the precombat main phase of the next seat's turn. */
function plusOne(g: ScenarioGame, card = WALKER): void {
  g.act(0).activate(card, { ability: 0 });
  g.passAll();
  g.advanceTo('precombatMain', { turn: 'next' });
}

describe('the cards are valid', () => {
  test('a dealtDamage trigger with a source filter and "that creature" is valid', () => {
    expect(validateCard(walker)).toEqual([]);
    expect(validateCard(doubleWalker)).toEqual([]);
    expect(validateCard(pickyWalker)).toEqual([]);
  });

  test('"that creature" is refused where no trigger names a source of the damage', () => {
    const bad = singleFace({
      name: 'SYNTHETIC Bad Watcher',
      manaCost: ['B'],
      types: ['creature'],
      colors: ['B'],
      colorIdentity: ['B'],
      power: 1,
      toughness: 1,
      oracleText: 'Whenever ~ is dealt combat damage, destroy that creature.',
      abilities: [
        {
          kind: 'triggered',
          trigger: { kind: 'dealtDamage', what: { kind: 'this' }, combat: true },
          effect: { kind: 'destroy', objects: { kind: 'triggerSources' } },
        },
      ],
    });
    expect(validateCard(bad)).not.toEqual([]);
  });

  test('a source filter that names a zone is refused', () => {
    const bad = singleFace({
      name: 'SYNTHETIC Bad Source Watcher',
      manaCost: ['B'],
      types: ['creature'],
      colors: ['B'],
      colorIdentity: ['B'],
      power: 1,
      toughness: 1,
      oracleText: 'Whenever a creature in a graveyard deals damage to ~, you gain 1 life.',
      abilities: [
        {
          kind: 'triggered',
          trigger: {
            kind: 'dealtDamage',
            what: { kind: 'this' },
            by: { types: ['creature'], zone: 'graveyard' },
          },
          effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
        },
      ],
    });
    expect(validateCard(bad)).not.toEqual([]);
  });
});

describe('whenever a creature deals combat damage to the planeswalker, destroy that creature (CR 120.3, 603.2)', () => {
  test('a creature that deals combat damage to it is destroyed', () => {
    const g = game();
    plusOne(g);
    g.playCombat({ attack: [{ attacker: BEARS, target: WALKER }], until: 'endOfCombat' });
    g.expect.counters(WALKER, { loyalty: 4 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('each opponent has its creature destroyed: attacks from two different opponents at three seats', () => {
    const g = game();
    plusOne(g);
    g.playCombat({ attack: [{ attacker: BEARS, target: WALKER }], until: 'endOfCombat' });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 2 });
    g.playCombat({ attack: [{ attacker: SPIDER, target: WALKER }], until: 'endOfCombat' });
    g.expect.counters(WALKER, { loyalty: 2 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 2 });
    g.expect.invariants();
  });

  test('two creatures that damage it in one combat are both destroyed', () => {
    const g = game(WALKER, { both: true });
    plusOne(g);
    g.playCombat({
      attack: [
        { attacker: BEARS, target: WALKER },
        { attacker: SPIDER, target: WALKER },
      ],
      until: 'declareBlockers',
    });
    g.passAll();
    // Two triggers of the walker: its controller orders them (CR 603.3b), and both resolve.
    g.expect.pending('orderTriggers', 0);
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.counters(WALKER, { loyalty: 2 });
  });

  test('a creature that deals combat damage to a player instead is not destroyed', () => {
    const g = game();
    plusOne(g);
    g.playCombat({ attack: [{ attacker: BEARS, target: { player: 0 } }], until: 'endOfCombat' });
    g.expect.life(0, 18);
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });

  test('the source filter is read: only a creature the filter names is destroyed', () => {
    const g = game(PICKY, { both: true });
    plusOne(g, PICKY);
    g.playCombat({
      attack: [
        { attacker: BEARS, target: PICKY },
        { attacker: SPIDER, target: PICKY },
      ],
      until: 'endOfCombat',
    });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
    g.expect.counters(PICKY, { loyalty: 2 });
  });

  test('before combat damage is dealt nothing is destroyed', () => {
    const g = game();
    plusOne(g);
    g.playCombat({ attack: [{ attacker: BEARS, target: WALKER }], until: 'declareBlockers' });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.counters(WALKER, { loyalty: 6 });
  });

  test('damage that is not combat damage does not trigger it, even from a creature', () => {
    const g = game();
    plusOne(g);
    g.act(1).activate(ARCHER, { targets: [WALKER] });
    g.passAll();
    g.expect.counters(WALKER, { loyalty: 5 });
    g.expect.zone(ARCHER, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('a creature destroyed by the damage it deals is destroyed once: no error', () => {
    const g = game(WALKER, { both: true });
    plusOne(g);
    g.playCombat({ attack: [{ attacker: SPIDER, target: WALKER }], until: 'endOfCombat' });
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.noObject(SPIDER, { zone: 'battlefield' });
    g.expect.invariants();
  });
});

describe('until your next turn (CR 611.2a, 500.1)', () => {
  test('without the +1 the creature is not destroyed', () => {
    const g = game();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.playCombat({ attack: [{ attacker: BEARS, target: WALKER }], until: 'endOfCombat' });
    g.expect.counters(WALKER, { loyalty: 3 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });

  test('it ends as the next turn of the controller begins: a creature that damages it afterwards lives', () => {
    const g = game();
    plusOne(g);
    // Seat 1's turn and seat 2's turn go by without an attack on it; seat 0's turn comes and the grant is gone.
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 1 });
    g.playCombat({ attack: [{ attacker: BEARS, target: WALKER }], until: 'endOfCombat' });
    g.expect.counters(WALKER, { loyalty: 4 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });

  test('two grants at once still destroy the creature once, with no error', () => {
    const g = game(DOUBLE);
    plusOne(g, DOUBLE);
    g.playCombat({ attack: [{ attacker: BEARS, target: DOUBLE }], until: 'endOfCombat' });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });
});
