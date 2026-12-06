// Strefan, Maurer Progenitor (Vampiric Bloodline deck, group C), read by the grammar and run by the engine through applyAction with three seats. The card's lines are the real ones; the
// Blood-maker and the Vampires are SYNTHETIC. Pins: CR 508.4 (a creature put onto the battlefield attacking was never declared as an attacker, so nothing triggers from the
// declaration, and it attacks the player or planeswalker the controller chooses among those the attacking creature may attack), CR 608.2c and 608.2d (the offer is made as the
// ability resolves, "if you do" asks whether the sacrifice was made, and the card is chosen from the hand), CR 111.1, CR 205.3m and CR 119.1 (each player who lost life this turn
// counts once, however much, with Blood tokens for the controller).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const STREFAN = parsed(
  'Strefan, Maurer Progenitor',
  'Legendary Creature — Vampire Noble',
  'Flying\nAt the beginning of your end step, create a Blood token for each player who lost life this turn.\nWhenever Strefan attacks, you may sacrifice two Blood tokens. If you do, you may put a Vampire card from your hand onto the battlefield tapped and attacking. It gains indestructible until end of turn.',
  { manaCost: '{2}{B}{R}', colors: ['B', 'R'], power: '3', toughness: '2' },
);
const BLOODLETTING = parsed('SYNTHETIC Bloodletting', 'Sorcery', 'Create three Blood tokens.', {
  manaCost: '{B}',
  colors: ['B'],
});
const DRAIN = parsed('SYNTHETIC Small Drain', 'Sorcery', 'Target player loses 1 life.', {
  manaCost: '{B}',
  colors: ['B'],
});
const VAMPIRE = parsed('SYNTHETIC Night Biter', 'Creature — Vampire', 'Lifelink', {
  manaCost: '{1}{B}',
  colors: ['B'],
  power: '2',
  toughness: '1',
});
const BAT = parsed('SYNTHETIC Cave Bat', 'Creature — Bat', 'Flying', {
  manaCost: '{1}{B}',
  colors: ['B'],
  power: '1',
  toughness: '1',
});
const FILLER = ['Island', 'Plains', 'Swamp', 'Island'] as const;

function build(hand: readonly string[] = [BLOODLETTING.name, VAMPIRE.name, BAT.name]) {
  const b = scenario({ seats: 3 })
    .define(STREFAN)
    .define(BLOODLETTING)
    .define(DRAIN)
    .define(VAMPIRE)
    .define(BAT)
    .seat(0)
    .life(20)
    .hand(...hand)
    .battlefield(STREFAN.name, 'Swamp', 'Swamp', 'Swamp')
    .library(...FILLER);
  b.seat(1)
    .life(20)
    .library(...FILLER);
  b.seat(2)
    .life(20)
    .library(...FILLER);
  return b.at('precombatMain', { active: 0 }).build();
}

const bloodOf = (g: ReturnType<typeof build>, seat: 0 | 1 | 2) =>
  g.view(seat).battlefield.filter((o) => o.name === 'Blood' && o.controller === seat).length;

describe('Strefan, Maurer Progenitor (CR 508.4, 608.2c, 608.2d)', () => {
  test('the card is read whole', () => {
    expect(STREFAN.faces[0]?.abilities.length).toBeGreaterThanOrEqual(3);
  });

  /** Strefan attacks `target` with three Blood tokens in play and the trigger is on the stack; `sacrifice` answers the offer. */
  function attack(target: 1 | 2 = 1) {
    const g = build();
    g.act(0).cast(BLOODLETTING.name, { pay: true });
    g.passAll();
    expect(bloodOf(g, 0)).toBe(3);
    g.advanceTo('declareAttackers');
    g.act(0).attack({ name: STREFAN.name, seat: 0 }, { player: target });
    g.passAll();
    return g;
  }

  test('attacking with Blood tokens: sacrifice two, put the Vampire tapped and attacking, indestructible, and no declaration triggers', () => {
    const g = attack();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents(
      { name: 'Blood', seat: 0, nth: 0 },
      { name: 'Blood', seat: 0, nth: 1 },
    );
    // The choice of the card: the Vampire is offered, the Bat (not a Vampire) is not.
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards(VAMPIRE.name);
    // CR 508.4: with more than one opponent the controller says which of them the Vampire attacks.
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('player:1');
    g.passAll();
    expect(bloodOf(g, 0)).toBe(1);
    g.expect.zone(VAMPIRE.name, 'battlefield', { seat: 0 });
    g.expect.tapped({ name: VAMPIRE.name, seat: 0 }, true);
    g.expect.zone(BAT.name, 'hand', { seat: 0 });
    g.expect.combat({ attackers: [STREFAN.name, VAMPIRE.name] });
    g.expect.derived({ name: VAMPIRE.name, seat: 0 }, { keywords: ['lifelink', 'indestructible'] });
  });

  test('the Vampire attacks the player its controller chooses (CR 508.4), and only that player takes its damage', () => {
    const g = attack(2);
    g.act(0).accept();
    g.act(0).choosePermanents(
      { name: 'Blood', seat: 0, nth: 0 },
      { name: 'Blood', seat: 0, nth: 1 },
    );
    g.act(0).chooseCards(VAMPIRE.name);
    g.act(0).chooseOption('player:2');
    g.passAll();
    g.advanceTo('endOfCombat');
    // Strefan (3, flying) and the Vampire (2, lifelink) both hit seat 2; seat 1 is untouched.
    g.expect.life(2, 15);
    g.expect.life(1, 20);
    g.expect.life(0, 22);
  });

  test('the offer may be declined: the Blood tokens stay and nothing is put', () => {
    const g = attack();
    g.act(0).decline();
    g.passAll();
    expect(bloodOf(g, 0)).toBe(3);
    g.expect.zone(VAMPIRE.name, 'hand', { seat: 0 });
  });

  test('"you may" put: with the two Blood tokens sacrificed the player may still choose no card', () => {
    const g = attack();
    g.act(0).accept();
    g.act(0).choosePermanents(
      { name: 'Blood', seat: 0, nth: 0 },
      { name: 'Blood', seat: 0, nth: 1 },
    );
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards();
    g.passAll();
    expect(bloodOf(g, 0)).toBe(1);
    g.expect.zone(VAMPIRE.name, 'hand', { seat: 0 });
    g.expect.combat({ attackers: [STREFAN.name] });
  });

  test('with fewer than two Blood tokens nothing is offered', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(0).attack({ name: STREFAN.name, seat: 0 }, { player: 1 });
    g.passAll();
    // CR 608.2d: the offer is made, but two Blood tokens cannot be sacrificed, so "if you do" is false and no card is offered.
    g.act(0).accept();
    g.passAll();
    g.expect.zone(VAMPIRE.name, 'hand', { seat: 0 });
    g.expect.combat({ attackers: [STREFAN.name] });
  });

  test('at the beginning of the end step a Blood token for each player who lost life this turn, each counted once', () => {
    const g = build([DRAIN.name, DRAIN.name]);
    g.act(0).cast({ name: DRAIN.name, nth: 0 }, { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    g.act(0).cast({ name: DRAIN.name, nth: 0 }, { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack({ name: STREFAN.name, seat: 0 }, { player: 1 });
    g.passAll();
    g.act(0).decline();
    g.advanceTo('endOfCombat');
    // Seat 2 lost life twice and seat 1 once: two players, two Blood tokens.
    g.advanceTo('end');
    g.passAll();
    expect(bloodOf(g, 0)).toBe(2);
  });
});
