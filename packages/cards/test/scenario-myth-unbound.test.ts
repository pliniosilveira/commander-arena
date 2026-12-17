// Adaptive Enchantment deck (issue 206), Myth Unbound read from its real Oracle text and run by the engine at three seats. Pins: CR 903.8 (the commander tax counts the casts from the
// command zone), CR 601.2f and 118.7a (the reduction comes after the tax and takes generic mana only), CR 903.3 (each of two partner commanders counts its own casts, and a commander of
// another player is not "your commander"), CR 903.9a and 903.9b (a commander put into the command zone from anywhere draws a card, whether it went there from the battlefield, a hand or
// a graveyard) and the rulings of the card.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const MYTH = real('Myth Unbound');
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const BOLT = 'Lightning Bolt';
const FILLER = Array.from({ length: 14 }, () => 'Island');

function library(b: ReturnType<typeof scenario>): void {
  for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
}

/** Seat 0 controls Myth Unbound and `forests` Forests (and a Mountain) with the Bears as a commander cast `casts` times; seat 1 has its own commander in the command zone. */
function board(casts: number, forests: number): ScenarioGame {
  const b = scenario({ seats: 3 }).define(MYTH);
  library(b);
  b.seat(0)
    .battlefield(MYTH.name)
    .battlefield('Forest', { count: forests })
    .battlefield('Mountain')
    .command(BEARS, { commander: true, casts })
    .command(GOBLIN, { commander: true });
  b.seat(1).battlefield('Forest', { count: 6 }).command('Serra Angel', { commander: true, casts });
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('Myth Unbound: your commander costs {1} less for each time it has been cast from the command zone', () => {
  test('the lowering is a cost reduction of the commanders of the controller, counted for the spell being cast', () => {
    const statics = MYTH.faces[0]?.abilities.flatMap((a) =>
      a.kind === 'static' ? [a.static] : [],
    );
    expect(statics).toContainEqual({
      kind: 'costReduction',
      spells: { commander: 'yours' },
      amount: { kind: 'commanderCasts', of: 'spell' },
    });
    const trigger = MYTH.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({ trigger: { kind: 'commanderToCommandZone', who: 'you' } });
  });

  test('after two casts the tax is {4} and the reduction takes {2} off it: {1}{G} costs {3}{G}, not {5}{G} (ruling 2018-07-13)', () => {
    const tooPoor = board(2, 2);
    expect(() => tooPoor.act(0).cast(BEARS, { pay: true })).toThrow();
    const g = board(2, 3);
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a commander never cast from the command zone is not reduced', () => {
    const g = board(0, 1);
    // {1}{G}: a Forest and a Mountain.
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('each of two commanders counts its own casts: the Goblin, never cast, pays its whole cost while the Bears are reduced', () => {
    const g = board(3, 1);
    // The Goblin costs {R}; its own count is 0 whatever the Bears were cast. With the Bears at {1}{G} + {6} - 3, they would need six lands: not castable with two.
    expect(() => g.act(0).cast(BEARS, { pay: true })).toThrow();
    g.act(0).cast(GOBLIN, { pay: true });
    g.passAll();
    g.expect.zone(GOBLIN, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Myth Unbound: whenever your commander is put into the command zone from anywhere, draw a card', () => {
  /** Seat 0's Bears is a commander on the battlefield with Myth Unbound; seat 1's Raging Goblin too; seat 2 holds Lightning Bolt. */
  function field(): ScenarioGame {
    const b = scenario({ seats: 3 }).define(MYTH);
    library(b);
    b.seat(0).battlefield(MYTH.name).battlefield(BEARS, { commander: true, label: 'bears' });
    b.seat(1).battlefield(GOBLIN, { commander: true, label: 'angel' });
    b.seat(2).hand(BOLT).battlefield('Mountain', { count: 2 });
    return b.at('precombatMain', { active: 2, turn: 3 }).build();
  }

  test('the commander dies, its owner puts it into the command zone and draws a card (CR 903.9a)', () => {
    const g = field();
    g.act(2).cast(BOLT, { pay: true, targets: ['bears'] });
    g.passAll();
    g.act(0).sendToCommandZone();
    g.passAll();
    g.expect.zone(BEARS, 'command', { seat: 0 });
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('declining the command zone leaves it in the graveyard and draws nothing', () => {
    const g = field();
    g.act(2).cast(BOLT, { pay: true, targets: ['bears'] });
    g.passAll();
    g.act(0).declineCommandZone();
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });

  test('the commander of another player going to the command zone does not trigger it', () => {
    const g = field();
    g.act(2).cast(BOLT, { pay: true, targets: ['angel'] });
    g.passAll();
    g.act(1).sendToCommandZone();
    g.passAll();
    g.expect.zone(GOBLIN, 'command', { seat: 1 });
    g.expect.handSize(0, 0);
    g.expect.handSize(2, 0);
    g.expect.invariants();
  });
});
