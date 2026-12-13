// Zaffai, Thunder Conductor (Prismari Performance commander deck, group B): the real Oracle wording under a SYNTHETIC name. "Magecraft: ... scry 1. If that spell's mana value is 5 or
// greater, create a 4/4 blue and red Elemental creature token. If that spell's mana value is 10 or greater, ~ deals 10 damage to an opponent chosen at random."
// Pins: CR 707.10 (a copy of a spell is not cast), CR 603.2 (the trigger), CR 202.3 (mana value, X is the value chosen as the spell was cast), CR 101.4 / 120.3 (one opponent picked by
// the game's seeded generator, never by a player), CR 111.4 (the token). The real text is also checked to be supported (the corpus file does not hold it).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const ZAFFAI_TEXT =
  "Magecraft — Whenever you cast or copy an instant or sorcery spell, scry 1. If that spell's mana value is 5 or greater, create a 4/4 blue and red Elemental creature token. If that spell's mana value is 10 or greater, ~ deals 10 damage to an opponent chosen at random.";
const ZAFFAI = parsed('SYNTHETIC Zaffai', 'Legendary Creature — Human Wizard', ZAFFAI_TEXT, {
  manaCost: '{3}{U}{R}',
  colors: ['U', 'R'],
  power: '3',
  toughness: '3',
});
const SMALL = parsed('SYNTHETIC Small Spell', 'Instant', 'You gain 1 life.', { manaCost: '{4}' });
const BIG = parsed('SYNTHETIC Big Spell', 'Sorcery', 'You gain 1 life.', { manaCost: '{5}' });
const HUGE = parsed('SYNTHETIC Huge Spell', 'Sorcery', 'You gain 1 life.', { manaCost: '{10}' });
const FILLER = ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest'] as const;

/** Both players pass until the stack is empty; the scry of the trigger is answered by keeping the cards on top (CR 701.22). */
function settle(g: ScenarioGame): void {
  for (
    let i = 0;
    i < 40 && (g.state.stack.length > 0 || g.state.pending?.kind === 'arrangeCards');
    i += 1
  ) {
    const d = g.state.pending;
    if (d?.kind === 'arrangeCards') g.choose({ kind: 'arrangeCards', top: d.cards, other: [] });
    else g.pass();
  }
  expect(g.state.stack).toEqual([]);
}

/** A table of `seats` players (CR 101.4: every opponent is a candidate); seat 0 controls Zaffai, a spell to cast and lands to pay with. */
function table(spell: string, seats: 2 | 3) {
  let b = scenario({ seats })
    .define(ZAFFAI)
    .define(SMALL)
    .define(BIG)
    .define(HUGE)
    .seat(0)
    .life(40)
    .battlefield(ZAFFAI.name)
    .battlefield('Forest', { count: 10 })
    .hand(spell)
    .library(...FILLER)
    .seat(1)
    .life(40)
    .library(...FILLER);
  if (seats === 3)
    b = b
      .seat(2)
      .life(40)
      .library(...FILLER);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Zaffai, Thunder Conductor: the mana value of the spell that triggered it (CR 202.3, 603.2; rulings 2021-04-16)', () => {
  test('a spell of mana value 4: scry only, no token, no damage', () => {
    const g = table(SMALL.name, 2);
    g.act(0).cast(SMALL.name, { pay: true });
    settle(g);
    g.expect.zone('Elemental', 'battlefield', { seat: 0, count: 0 });
    g.expect.life(1, 40);
  });

  test('a spell of mana value 5: a 4/4 blue and red Elemental token, no damage', () => {
    const g = table(BIG.name, 2);
    g.act(0).cast(BIG.name, { pay: true });
    settle(g);
    g.expect.zone('Elemental', 'battlefield', { seat: 0, count: 1 });
    g.expect.pt('Elemental', 4, 4);
    g.expect.derived('Elemental', { colors: ['U', 'R'] });
    g.expect.life(1, 40);
  });

  test('a spell of mana value 10: the token and 10 damage to the one opponent', () => {
    const g = table(HUGE.name, 2);
    g.act(0).cast(HUGE.name, { pay: true });
    settle(g);
    g.expect.zone('Elemental', 'battlefield', { seat: 0, count: 1 });
    g.expect.life(1, 30);
  });

  test('three seats: exactly one of the two opponents takes the 10 damage, and the controller none', () => {
    const g = table(HUGE.name, 3);
    g.act(0).cast(HUGE.name, { pay: true });
    settle(g);
    const lives = [0, 1, 2].map((s) => g.state.seats[s]?.life);
    expect(lives[0]).toBe(41); // the spell's own gain of 1 life
    expect([lives[1], lives[2]].sort()).toEqual([30, 40]);
  });

  test('the pick comes from the seeded generator: every opponent is picked in some game', () => {
    const hit = new Set<number>();
    for (let seed = 1; seed <= 24; seed += 1) {
      const g = scenario({ seats: 3 })
        .define(ZAFFAI)
        .define(HUGE)
        .seed(seed)
        .seat(0)
        .life(40)
        .battlefield(ZAFFAI.name)
        .battlefield('Forest', { count: 10 })
        .hand(HUGE.name)
        .library(...FILLER)
        .seat(1)
        .life(40)
        .library(...FILLER)
        .seat(2)
        .life(40)
        .library(...FILLER)
        .at('precombatMain', { active: 0 })
        .build();
      g.act(0).cast(HUGE.name, { pay: true });
      settle(g);
      hit.add(g.state.seats[1]?.life === 30 ? 1 : 2);
    }
    expect([...hit].sort()).toEqual([1, 2]);
  });
});
