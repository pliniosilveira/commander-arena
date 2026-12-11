// Mutant Menace deck (issue 123), the group of counters, damage triggers and conditionals: the REAL Oracle text of the cards (the corpus's golden.jsonl) goes through the grammar
// with no override and is played through applyAction with two to four seats. Pins: CR 107.3m (X of the spell an enters trigger reads), CR 202.3 (mana value), CR 115.1 and 608.2b
// (targets whose total is limited, read again as the ability resolves), CR 701.16a (investigate), CR 603.2 (the damage a trigger is about).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 12 }, () => 'Island');
const fill = (b: ReturnType<typeof scenario>, seats: number) => {
  for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
  return b;
};

describe('Rampaging Yao Guai: "destroy any number of target artifacts and/or enchantments with total mana value X or less"', () => {
  const YAO = real('Rampaging Yao Guai');
  const one = parsed('SYNTHETIC Trinket', 'Artifact', '', { manaCost: '{1}' });
  const two = parsed('SYNTHETIC Charm', 'Enchantment', '', { manaCost: '{1}{W}' });
  const three = parsed('SYNTHETIC Relic', 'Artifact', '', { manaCost: '{3}' });

  const board = (seats: 2 | 3 | 4, x: number): ScenarioGame => {
    const b = scenario({ seats }).define(YAO).define(one).define(two).define(three);
    fill(b, seats);
    b.seat(0)
      .hand(YAO.name)
      .pool('G'.repeat(3 + x));
    b.seat(1).battlefield(one.name, { label: 'one' }).battlefield(three.name, { label: 'three' });
    b.seat(seats - 1).battlefield(two.name, { label: 'two' });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const enter = (g: ScenarioGame, x: number) => {
    g.act(0).cast(YAO.name, { x, pay: true });
    g.passAll();
  };

  test('the decision limits the targets to total mana value X (read from the X it was cast with, CR 107.3m)', () => {
    const g = board(3, 3);
    enter(g, 3);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    expect(d.specs[0]?.totalManaValueAtMost).toBe(3);
    expect(d.specs[0]?.legal).toHaveLength(3);
    // 1 + 3 is 4: more than 3.
    expect(() => g.act(0).chooseTargets('one', 'three')).toThrow(/rejected/);
    g.act(0).chooseTargets('one', 'two');
    g.passAll();
    g.expect.zone('SYNTHETIC Trinket', 'graveyard', { seat: 1 });
    g.expect.zone('SYNTHETIC Charm', 'graveyard', { seat: 2 });
    g.expect.zone('SYNTHETIC Relic', 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('X of 0 can destroy nothing, and choosing no target is allowed', () => {
    const g = board(2, 0);
    enter(g, 0);
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.zone('SYNTHETIC Trinket', 'battlefield', { seat: 1 });
    g.expect.zone('SYNTHETIC Relic', 'battlefield', { seat: 1 });
  });

  test('a larger X lets every artifact and enchantment be destroyed, of any player (four seats)', () => {
    const g = board(4, 6);
    enter(g, 6);
    g.act(0).chooseTargets('one', 'two', 'three');
    g.passAll();
    g.expect.zone('SYNTHETIC Trinket', 'graveyard', { seat: 1 });
    g.expect.zone('SYNTHETIC Charm', 'graveyard', { seat: 3 });
    g.expect.zone('SYNTHETIC Relic', 'graveyard', { seat: 1 });
  });

  test('it enters with X +1/+1 counters', () => {
    const g = board(2, 2);
    enter(g, 2);
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.pt(YAO.name, 4, 4);
  });
});

const vanilla = (name: string, type: string, p: string, t: string, cost = '{1}') =>
  parsed(`SYNTHETIC ${name}`, type, '', { manaCost: cost, power: p, toughness: t });

describe('Piper Wright: "investigate that many times"', () => {
  const PIPER = real('Piper Wright, Publick Reporter');
  const build = (seats: 2 | 3 | 4, counters: number) => {
    const b = scenario({ seats }).define(PIPER);
    fill(b, seats);
    b.seat(0).battlefield(PIPER.name, counters > 0 ? { counters: { '+1/+1': counters } } : {});
    b.seat(0).battlefield('Island', 'Island');
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test.each([2, 3, 4] as const)('%i seats: 3 combat damage makes 3 Clues', (seats) => {
    const g = build(seats, 2);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: { name: PIPER.name }, target: { player: seats - 1 } }]);
    g.advanceTo('endOfCombat');
    g.expect.life(seats - 1, 37);
    g.expect.zone('Clue', 'battlefield', { seat: 0, count: 3 });
    g.expect.invariants();
  });

  test('sacrificing a Clue puts a +1/+1 counter on a creature you control', () => {
    const g = build(2, 0);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: { name: PIPER.name }, target: { player: 1 } }]);
    g.advanceTo('endOfCombat');
    g.expect.zone('Clue', 'battlefield', { seat: 0, count: 1 });
    g.act(0).activate('Clue', { ability: 0, pay: true });
    g.passAll();
    g.expect.counters(PIPER.name, { '+1/+1': 1 });
  });
});

describe('Hancock, Ghoulish Mayor: "gets +X/+X, where X is the number of counters on Hancock"', () => {
  const HANCOCK = real('Hancock, Ghoulish Mayor');
  const ZOMBIE = vanilla('Ghoul', 'Creature — Zombie', '1', '1');
  const MUTANT = vanilla('Mutie', 'Creature — Mutant', '2', '2');
  const BEAR = vanilla('Bear', 'Creature — Bear', '2', '2');

  test.each([2, 3, 4] as const)('%i seats: other Zombies and Mutants you control only', (seats) => {
    const b = scenario({ seats }).define(HANCOCK).define(ZOMBIE).define(MUTANT).define(BEAR);
    fill(b, seats);
    b.seat(0)
      .battlefield(HANCOCK.name, { counters: { '+1/+1': 1, oil: 1 } })
      .battlefield(ZOMBIE.name, { label: 'mine' })
      .battlefield(MUTANT.name)
      .battlefield(BEAR.name);
    b.seat(1).battlefield(ZOMBIE.name, { label: 'theirs' });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    // Two counters on Hancock (+1/+1 and oil): +2/+2 to the others, none to Hancock itself or to a Bear or an opponent's Zombie.
    g.expect.pt('mine', 3, 3);
    g.expect.pt(MUTANT.name, 4, 4);
    g.expect.pt(BEAR.name, 2, 2);
    g.expect.pt('theirs', 1, 1);
    g.expect.pt(HANCOCK.name, 3, 2);
    g.expect.invariants();
  });

  test('with no counters it gives nothing, and undying brings it back with one counter', () => {
    const burn = parsed('SYNTHETIC Zap', 'Instant', '~ deals 5 damage to target creature.', {
      manaCost: '{R}',
    });
    const b = scenario({ seats: 3 }).define(HANCOCK).define(ZOMBIE).define(burn);
    fill(b, 3);
    b.seat(0)
      .battlefield(HANCOCK.name)
      .battlefield(ZOMBIE.name, { label: 'mine' })
      .hand(burn.name)
      .pool('R');
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.expect.pt('mine', 1, 1);
    g.act(0).cast(burn.name, { targets: [{ name: HANCOCK.name }], pay: true });
    g.passAll();
    g.expect.zone(HANCOCK.name, 'battlefield', { seat: 0 });
    g.expect.counters(HANCOCK.name, { '+1/+1': 1 });
    g.expect.pt('mine', 2, 2);
  });
});

describe('Marcus, Mutant Mayor: draw if the creature has a +1/+1 counter, otherwise put one on it', () => {
  const MARCUS = real('Marcus, Mutant Mayor');
  const BEAR = vanilla('Bear', 'Creature — Bear', '2', '2');

  test.each([2, 3, 4] as const)('%i seats: each attacker is judged on its own', (seats) => {
    const b = scenario({ seats }).define(MARCUS).define(BEAR);
    fill(b, seats);
    b.seat(0)
      .battlefield(BEAR.name, { label: 'marked', counters: { '+1/+1': 1 } })
      .battlefield(BEAR.name, { label: 'plain' });
    b.seat(0).battlefield(MARCUS.name);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: 'marked', target: { player: 1 } },
      { attacker: 'plain', target: { player: seats - 1 } },
    ]);
    g.advanceTo('combatDamage');
    g.act(0).orderTriggers(0, 1);
    g.advanceTo('endOfCombat');
    g.expect.handSize(0, 1);
    g.expect.counters('marked', { '+1/+1': 1 });
    g.expect.counters('plain', { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('a creature an opponent controls does not trigger it', () => {
    const b = scenario({ seats: 3 }).define(MARCUS).define(BEAR);
    fill(b, 3);
    b.seat(0).battlefield(MARCUS.name);
    b.seat(1).battlefield(BEAR.name, { label: 'theirs' });
    const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([{ attacker: 'theirs', target: { player: 2 } }]);
    g.advanceTo('endOfCombat');
    g.expect.handSize(0, 0);
    g.expect.counters('theirs', {});
  });
});

describe('Jason Bright, Glowing Prophet: "if its power was different from its base power, draw a card"', () => {
  const JASON = real('Jason Bright, Glowing Prophet');
  const ZOMBIE = vanilla('Ghoul', 'Creature — Zombie', '2', '2');
  const BEAR = vanilla('Bear', 'Creature — Bear', '2', '2');
  const burn = parsed('SYNTHETIC Zap', 'Instant', '~ deals 9 damage to target creature.', {
    manaCost: '{R}',
  });

  const kill = (seats: 2 | 3 | 4, victim: string, counters: boolean) => {
    const b = scenario({ seats }).define(JASON).define(ZOMBIE).define(BEAR).define(burn);
    fill(b, seats);
    b.seat(0)
      .battlefield(JASON.name)
      .battlefield(victim, counters ? { counters: { '+1/+1': 1 } } : {})
      .hand(burn.name)
      .pool('R');
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(burn.name, { targets: [{ name: victim }], pay: true });
    g.passAll();
    return g;
  };

  test.each([2, 3, 4] as const)('%i seats: a Zombie that had a counter draws a card', (seats) => {
    const g = kill(seats, ZOMBIE.name, true);
    g.expect.zone(ZOMBIE.name, 'graveyard', { seat: 0 });
    g.expect.handSize(0, 1);
  });

  test('a Zombie with its base power draws nothing', () => {
    const g = kill(3, ZOMBIE.name, false);
    g.expect.zone(ZOMBIE.name, 'graveyard', { seat: 0 });
    g.expect.handSize(0, 0);
  });

  test('a creature that is neither Zombie nor Mutant draws nothing', () => {
    const g = kill(3, BEAR.name, true);
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
    g.expect.handSize(0, 0);
  });
});

describe('Agent Frank Horrigan: proliferate twice; indestructible while it attacked this turn', () => {
  const FRANK = real('Agent Frank Horrigan');
  const BEAR = vanilla('Bear', 'Creature — Bear', '2', '2');

  test.each([2, 3, 4] as const)(
    '%i seats: attacking proliferates twice and makes it indestructible',
    (seats) => {
      const b = scenario({ seats }).define(FRANK).define(BEAR);
      fill(b, seats);
      b.seat(0)
        .battlefield(FRANK.name)
        .battlefield(BEAR.name, { label: 'marked', counters: { oil: 1 } });
      const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
      g.expect.derived(FRANK.name, { keywords: ['trample'] });
      g.advanceTo('declareAttackers');
      g.act(0).declareAttackers([{ attacker: { name: FRANK.name }, target: { player: 1 } }]);
      g.passAll();
      g.act(0).choosePermanents('marked');
      g.act(0).choosePermanents('marked');
      g.expect.counters('marked', { oil: 3 });
      g.expect.derived(FRANK.name, { keywords: ['trample', 'indestructible'] });
      g.expect.invariants();
    },
  );

  test('it enters, proliferating twice, and is not indestructible until it attacks', () => {
    const b = scenario({ seats: 3 }).define(FRANK).define(BEAR);
    fill(b, 3);
    b.seat(0)
      .hand(FRANK.name)
      .pool('BGCCCCC')
      .battlefield(BEAR.name, { label: 'marked', counters: { oil: 1 } });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(FRANK.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents('marked');
    g.act(0).choosePermanents('marked');
    g.expect.counters('marked', { oil: 3 });
    g.expect.derived(FRANK.name, { keywords: ['trample'] });
  });
});

describe('Mutational Advantage: permanents with counters gain hexproof and indestructible, and damage to them is prevented', () => {
  const ADV = real('Mutational Advantage');
  const BEAR = vanilla('Bear', 'Creature — Bear', '2', '2');
  const burn = parsed('SYNTHETIC Zap', 'Instant', '~ deals 5 damage to target creature.', {
    manaCost: '{R}',
  });

  test.each([2, 3, 4] as const)(
    '%i seats: only the ones with counters are protected, then it proliferates',
    (seats) => {
      const b = scenario({ seats }).define(ADV).define(BEAR).define(burn);
      fill(b, seats);
      b.seat(0)
        .hand(ADV.name, burn.name, burn.name)
        .pool('GUCRR')
        .battlefield(BEAR.name, { label: 'marked', counters: { oil: 1 } })
        .battlefield(BEAR.name, { label: 'plain' });
      b.seat(1).battlefield(BEAR.name, { label: 'theirs', counters: { oil: 1 } });
      const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
      g.act(0).cast(ADV.name, { pay: true });
      g.passAll();
      g.act(0).choosePermanents('marked');
      g.expect.counters('marked', { oil: 2 });
      g.expect.derived('marked', { keywords: ['hexproof', 'indestructible'] });
      g.expect.derived('plain', { keywords: [] });
      // Damage to the protected creature is prevented; the creature without counters is not protected.
      g.act(0).cast(`${burn.name}[0]`, { targets: ['marked'], pay: true });
      g.passAll();
      g.expect.zone(BEAR.name, 'battlefield', { seat: 0, count: 2 });
      g.expect.damage('marked', 0);
      g.act(0).cast(burn.name, { targets: ['plain'], pay: true });
      g.passAll();
      g.expect.zone(BEAR.name, 'battlefield', { seat: 0, count: 1 });
      g.expect.invariants();
    },
  );
});
