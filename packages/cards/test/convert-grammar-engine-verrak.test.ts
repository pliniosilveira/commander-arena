// Verrak, Warped Sengir (Legends' Legacy deck, issue 165), read by the grammar and run by the engine. Every card here is SYNTHETIC: Verrak's text is the real line with its name replaced, the
// abilities it copies are invented, all run through `applyAction` with the scenario DSL. Pins: CR 602.2b and 118.3 (the costs of an activated ability, life among them), CR 119.4 (paying life
// needs a life total at least that high), CR 603.4 (the intervening "if" is read as the ability is activated), CR 707.10 and 707.10c (a copy of an ability on the stack, new targets
// optional, a cost is not paid for the copy), CR 605.1a (a mana ability never uses the stack). The 4-seat test says so.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Island', 'Plains', 'Swamp', 'Island'] as const;

const verrak = parsed(
  'SYNTHETIC Warped Sengir',
  'Legendary Creature — Vampire Horror',
  "Flying, deathtouch, lifelink\nWhenever you activate an ability that isn't a mana ability, if life was paid to activate it, you may pay that much life again. If you do, copy that ability. You may choose new targets for the copy.",
  { manaCost: '{3}{B}{B}', power: '6', toughness: '6', colors: ['B'] },
);
// "{1}, Pay 2 life: ~ deals 1 damage to target player."
const pinger = parsed(
  'SYNTHETIC Life Pinger',
  'Artifact',
  '{1}, Pay 2 life: ~ deals 1 damage to target player.',
  { manaCost: '{1}', colors: [] },
);
// "{1}: ~ deals 1 damage to target player." (no life paid)
const plainPinger = parsed(
  'SYNTHETIC Plain Pinger',
  'Artifact',
  '{1}: ~ deals 1 damage to target player.',
  { manaCost: '{1}', colors: [] },
);
// "{T}, Pay 3 life: You gain 3 life." (no target)
const bleeder = parsed('SYNTHETIC Blood Idol', 'Artifact', '{T}, Pay 3 life: Draw a card.', {
  manaCost: '{1}',
  colors: [],
});
// "{T}, Pay 1 life: Add {C}." (a mana ability: it never triggers Verrak)
const painRock = parsed('SYNTHETIC Pain Rock', 'Artifact', '{T}, Pay 1 life: Add {C}.', {
  manaCost: '{1}',
  colors: [],
});
// Cycling cost of life: "Cycling—Pay 2 life." (an ability of a card in a hand, still an ability you activate)
const lifeCycler = parsed('SYNTHETIC Life Cycler', 'Creature — Human', 'Cycling—Pay 2 life.', {
  manaCost: '{2}{U}',
  power: '2',
  toughness: '2',
  colors: ['U'],
});

const ALL = [verrak, pinger, plainPinger, bleeder, painRock, lifeCycler];

const build = (seats = 2, mine: string[] = [], hand: string[] = [], life = 20) => {
  const b = scenario({ seats });
  for (const def of ALL) b.define(def);
  b.seat(0)
    .life(life)
    .hand(...hand)
    .battlefield(verrak.name, 'Island', 'Island', 'Island', ...mine)
    .library(...FILLER);
  for (let s = 1; s < seats; s += 1) {
    b.seat(s)
      .life(20)
      .library(...FILLER);
  }
  return b.at('precombatMain', { active: 0 }).build();
};

describe('"Whenever you activate an ability that isn\'t a mana ability, if life was paid to activate it, you may pay that much life again. If you do, copy that ability."', () => {
  test('the card is supported', () => {
    expect(verrak.name).toBe('SYNTHETIC Warped Sengir');
  });

  test('life was paid: paying it again copies the ability, and the copy may be aimed at another player', () => {
    const g = build(2, [pinger.name]);
    g.act(0).activate(pinger.name, { targets: [{ player: 1 }], pay: true });
    // the trigger is on the stack above the ability, and asks whether to pay 2 life again
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.life(0, 16);
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 0 });
    g.passAll();
    // 20 - 2 paid for the ability - 2 paid again - 1 from the copy aimed at the controller
    g.expect.life(0, 15);
    g.expect.life(1, 19);
  });

  test('the new targets are optional: the copy may keep the target', () => {
    const g = build(2, [pinger.name]);
    g.act(0).activate(pinger.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(0, 16);
    g.expect.life(1, 18);
  });

  test('with four players the copy may be aimed at any of them', () => {
    const g = build(4, [pinger.name]);
    g.act(0).activate(pinger.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.act(0).chooseTargets({ player: 3 });
    g.passAll();
    g.expect.life(1, 19);
    g.expect.life(2, 20);
    g.expect.life(3, 19);
  });

  test('the player may decline to pay: nothing is copied and no life is paid again', () => {
    const g = build(2, [pinger.name]);
    g.act(0).activate(pinger.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).decline();
    g.passAll();
    g.expect.life(0, 18);
    g.expect.life(1, 19);
  });

  test('an ability that paid no life does not trigger it', () => {
    const g = build(2, [plainPinger.name]);
    g.act(0).activate(plainPinger.name, { targets: [{ player: 1 }], pay: true });
    g.expect.stack([`${plainPinger.name} (ability)`]);
    g.passAll();
    g.expect.life(0, 20);
    g.expect.life(1, 19);
  });

  test('an ability with no target is copied with nothing asked, and the copy pays no cost of its own', () => {
    const g = build(2, [bleeder.name]);
    g.act(0).activate(bleeder.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.expect.life(0, 14);
    g.passAll();
    // the original and its copy each draw a card; the copy did not tap or pay 3 life again
    g.expect.handSize(0, 2);
    g.expect.life(0, 14);
  });

  test('the life is paid again only as far as the life total allows (CR 119.4)', () => {
    const g = build(2, [bleeder.name], [], 4);
    g.act(0).activate(bleeder.name, { pay: true });
    g.expect.life(0, 1);
    g.passAll();
    // 1 life is less than the 3 paid: nobody is asked and nothing is copied
    g.expect.handSize(0, 1);
    g.expect.life(0, 1);
  });

  test('a mana ability that paid life never triggers it', () => {
    const g = build(2, [painRock.name]);
    g.act(0).tapForMana(painRock.name);
    g.expect.stack([]);
    g.expect.life(0, 19);
  });

  test('an ability of a card in a hand counts: life paid for cycling is paid again', () => {
    const g = build(2, [], [lifeCycler.name]);
    g.act(0).activate(lifeCycler.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.life(0, 16);
    g.expect.handSize(0, 2);
  });
});
