// Sneak on a creature (Splinter, Hamato Yoshi shape): "Sneak {B} (You may cast this spell for {B} if you also return an unblocked attacker you control to hand during the declare blockers
// step. He enters tapped and attacking.)" The permanent a spell cast for its sneak cost becomes enters tapped and attacking the same player, planeswalker or battle as the creature returned
// for the cost (the rulings of 2026-01-27 on Splinter, Hamato Yoshi); it was never declared as an attacker, so "whenever a creature attacks" does not trigger.
// Pins: CR 702.190a and 702.190b (Sneak), CR 508.4 and 508.4d (put onto the battlefield attacking in the declare blockers step: unblocked; it never "attacked"), CR 508.4a (what it would
// attack is gone: it enters but is not attacking). Cards: SYNTHETIC, defined here, and real fixtures.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SNEAKER = 'SYNTHETIC Sneaking Rat';
const sneaker = singleFace({
  name: SNEAKER,
  manaCost: ['1', 'B'],
  types: ['creature'],
  subtypes: ['Rat', 'Ninja'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 1,
  toughness: 3,
  oracleText: 'Sneak {B}',
  alternativeCosts: [{ kind: 'sneak', cost: [{ kind: 'mana', symbols: ['B'] }] }],
  abilities: [],
});

// SYNTHETIC: "Whenever a creature you control attacks, you gain 1 life."
const WATCHER = 'SYNTHETIC Attack Watcher';
const watcher = singleFace({
  name: WATCHER,
  manaCost: ['W'],
  types: ['enchantment'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'Whenever a creature you control attacks, you gain 1 life.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { types: ['creature'], controller: 'you' } },
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
    },
  ],
});

const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 10 }, () => 'Swamp');

const WALKER = 'SYNTHETIC Vanilla Planeswalker'; // loyalty 4, set to 3 below

const table = (extra: readonly string[] = []) =>
  scenario({ seats: 3 })
    .define(sneaker)
    .define(watcher)
    .seat(0)
    .library(...FILLER)
    .hand(SNEAKER, 'Lightning Bolt')
    .battlefield(BEARS, 'Swamp', 'Mountain', ...extra)
    .seat(1)
    .library(...FILLER)
    .battlefield(WALKER, { counters: { loyalty: 3 } })
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();

describe('a creature cast for its sneak cost enters tapped and attacking', () => {
  test('the card is valid', () => {
    expect(validateCard(sneaker)).toEqual([]);
  });

  test('it attacks the player the returned creature attacked, tapped and unblocked', () => {
    const g = table();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS, { player: 2 });
    g.advanceTo('declareBlockers');
    g.act(0).cast(SNEAKER, { alternative: 'sneak', pay: true });
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    const before = g.state.seats[2]?.life ?? 0;
    g.passAll();
    g.expect.zone(SNEAKER, 'battlefield', { seat: 0 });
    g.expect.tapped(SNEAKER, true);
    g.expect.combat({ blocked: [], targets: [{ attacker: SNEAKER, target: { player: 2 } }] });
    g.advanceTo('combatDamage');
    g.expect.life(2, before - 1);
  });

  test('it never attacked: an attack trigger does not see it', () => {
    const g = table([WATCHER]);
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS, { player: 1 });
    g.passAll();
    g.advanceTo('declareBlockers');
    const life = g.state.seats[0]?.life;
    g.act(0).cast(SNEAKER, { alternative: 'sneak', pay: true });
    g.passAll();
    g.expect.combat({ targets: [{ attacker: SNEAKER, target: { player: 1 } }] });
    expect(g.state.seats[0]?.life).toBe(life);
  });

  test('it attacks the planeswalker the returned creature attacked', () => {
    const g = table();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS, WALKER);
    g.advanceTo('declareBlockers');
    g.act(0).cast(SNEAKER, { alternative: 'sneak', pay: true });
    g.passAll();
    g.expect.combat({ targets: [{ attacker: SNEAKER, target: WALKER }] });
  });

  test('the planeswalker is gone as the spell resolves: it enters tapped, not attacking (CR 508.4a)', () => {
    const g = table();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS, WALKER);
    g.advanceTo('declareBlockers');
    g.act(0).cast(SNEAKER, { alternative: 'sneak', pay: true });
    g.act(0).cast('Lightning Bolt', { targets: [WALKER], pay: true });
    g.passAll();
    g.expect.zone(WALKER, 'graveyard', { seat: 1 });
    g.passAll();
    g.expect.zone(SNEAKER, 'battlefield', { seat: 0 });
    g.expect.tapped(SNEAKER, true);
    const rat = g.id(SNEAKER);
    expect(g.state.combat?.attackers.some((a) => a.object === rat)).toBe(false);
  });
});
