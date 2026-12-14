// Cass, Hand of Vengeance (REAL Oracle text, SYNTHETIC stand-in permanents), read through the grammar only and played through applyAction with two to four seats.
// Pins: CR 603.10a and 113.7a (a "dies" trigger looks back: what was attached to the creature as it left), CR 603.4 (the intervening "if" is checked as it triggers and as it resolves),
// CR 303.4f and 303.4g (an Aura card put onto the battlefield attached to the target; one that cannot enchant it stays), CR 701.3 and 701.3b (Equipment moved to the target), CR 608.2d
// (the controller chooses among the Auras and the Equipment as the effect resolves).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const CASS = parsed(
  'Cass, Hand of Vengeance',
  'Legendary Creature — Human Ranger',
  'Vigilance\nWhenever Cass or another creature you control dies, if it was enchanted or equipped, return any number of Aura cards that were attached to it from your graveyard to the battlefield attached to target creature, then attach any number of Equipment that were attached to it to that creature.',
  { manaCost: '{2}{R}{W}', power: '4', toughness: '3' },
);
const BEAR_A = parsed('SYNTHETIC Bear A', 'Creature — Bear', '', {
  manaCost: '{1}',
  power: '2',
  toughness: '2',
});
const BEAR_B = parsed('SYNTHETIC Bear B', 'Creature — Bear', '', {
  manaCost: '{1}',
  power: '2',
  toughness: '2',
});
const FOE = parsed('SYNTHETIC Foe', 'Creature — Goblin', '', {
  manaCost: '{1}',
  power: '2',
  toughness: '2',
});
const BOOST = parsed(
  'SYNTHETIC Boost Aura',
  'Enchantment — Aura',
  'Enchant creature\nEnchanted creature gets +1/+0.',
  { manaCost: '{1}{W}', colors: ['W'] },
);
const OWN_ONLY = parsed(
  'SYNTHETIC Own Aura',
  'Enchantment — Aura',
  'Enchant creature you control\nEnchanted creature gets +0/+1.',
  { manaCost: '{W}', colors: ['W'] },
);
const STRAY = parsed(
  'SYNTHETIC Stray Aura',
  'Enchantment — Aura',
  'Enchant creature\nEnchanted creature gets +0/+2.',
  { manaCost: '{W}', colors: ['W'] },
);
const BLADE = parsed(
  'SYNTHETIC Blade',
  'Artifact — Equipment',
  'Equipped creature gets +1/+0.\nEquip {1}',
  { manaCost: '{1}' },
);
const FILLER = Array.from({ length: 30 }, () => 'Island');
const BOLT = 'Lightning Bolt';

interface Options {
  readonly seats?: 2 | 3 | 4;
  /** What is attached to Bear A. */
  readonly onBearA?: readonly string[];
  /** Cards already in seat 0's graveyard. */
  readonly graveyard?: readonly string[];
}

const start = ({ seats = 3, onBearA = [BOOST.name, BLADE.name], graveyard = [] }: Options = {}) => {
  const b = scenario({ seats })
    .define(CASS)
    .define(BEAR_A)
    .define(BEAR_B)
    .define(FOE)
    .define(BOOST)
    .define(OWN_ONLY)
    .define(STRAY)
    .define(BLADE);
  const mine = b
    .seat(0)
    .hand(BOLT)
    .battlefield('Mountain', { count: 2 })
    .battlefield(CASS.name)
    .battlefield(BEAR_A.name, { label: 'a' })
    .battlefield(BEAR_B.name);
  for (const name of onBearA) mine.battlefield(name, { attachedTo: 'a' });
  for (const name of graveyard) mine.graveyard(name);
  mine.library(...FILLER);
  for (let seat = 1; seat < seats; seat += 1) {
    const theirs = b.seat(seat).library(...FILLER);
    if (seat === 1) theirs.battlefield(FOE.name);
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

type Game = ReturnType<typeof start>;

const bolt = (g: Game, target: string) => {
  g.act(0).cast(BOLT).targets([target]).pay();
  g.passAll();
};

describe('Cass, Hand of Vengeance: the Auras and the Equipment that were attached to a creature that died', () => {
  test.each([2, 3, 4] as const)(
    '%i seats: the Aura card returns attached to the target and the Equipment moves to it',
    (seats) => {
      const g = start({ seats });
      bolt(g, 'a');
      g.act(0).chooseTargets(BEAR_B.name);
      g.passAll();
      g.act(0).chooseCards(BOOST.name);
      g.act(0).choosePermanents(BLADE.name);
      g.expect.zone(BEAR_A.name, 'graveyard', { seat: 0 });
      g.expect.attached(BOOST.name, BEAR_B.name);
      g.expect.attached(BLADE.name, BEAR_B.name);
      // 2/2 with +1/+0 from the Aura and +1/+0 from the Equipment.
      g.expect.pt(BEAR_B.name, 4, 2);
    },
  );

  test('"any number": none of them may be chosen, and they stay where they are', () => {
    const g = start();
    bolt(g, 'a');
    g.act(0).chooseTargets(BEAR_B.name);
    g.passAll();
    g.act(0).chooseCards();
    g.act(0).choosePermanents();
    g.expect.zone(BOOST.name, 'graveyard', { seat: 0 });
    g.expect.attached(BLADE.name, null);
    g.expect.pt(BEAR_B.name, 2, 2);
  });

  test('only the Aura cards that were attached to that creature are offered, not other Auras of the graveyard', () => {
    const g = start({ graveyard: [STRAY.name] });
    bolt(g, 'a');
    g.act(0).chooseTargets(BEAR_B.name);
    g.passAll();
    const asked = g.state.pending;
    if (asked?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${asked?.kind}`);
    expect(asked.legal).toHaveLength(1);
    g.act(0).chooseCards(BOOST.name);
    g.act(0).choosePermanents(BLADE.name);
    g.expect.zone(STRAY.name, 'graveyard', { seat: 0 });
    g.expect.attached(BOOST.name, BEAR_B.name);
  });

  test('an Aura that cannot enchant the target (CR 303.4g) is not returned: it stays in the graveyard', () => {
    const g = start({ onBearA: [OWN_ONLY.name, BOOST.name] });
    bolt(g, 'a');
    // The opponent's creature is a legal target of the trigger, but "enchant creature you control" cannot be attached to it.
    g.act(0).chooseTargets(FOE.name);
    g.passAll();
    const asked = g.state.pending;
    if (asked?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${asked?.kind}`);
    expect(asked.legal).toHaveLength(1);
    g.act(0).chooseCards(BOOST.name);
    g.expect.zone(OWN_ONLY.name, 'graveyard', { seat: 0 });
    g.expect.attached(BOOST.name, FOE.name);
    // The Aura is controlled by you whatever it enchants (CR 303.4f): put onto the battlefield by your effect.
    g.expect.pt(FOE.name, 3, 2);
  });

  test('only Equipment: no Aura card is asked about, the Equipment moves', () => {
    const g = start({ onBearA: [BLADE.name] });
    bolt(g, 'a');
    g.act(0).chooseTargets(BEAR_B.name);
    g.passAll();
    g.act(0).choosePermanents(BLADE.name);
    g.expect.attached(BLADE.name, BEAR_B.name);
  });

  test('only an Aura: the Equipment is not asked about', () => {
    const g = start({ onBearA: [BOOST.name] });
    bolt(g, 'a');
    g.act(0).chooseTargets(BEAR_B.name);
    g.passAll();
    g.act(0).chooseCards(BOOST.name);
    g.expect.attached(BOOST.name, BEAR_B.name);
    expect(g.state.pending?.kind).toBe('priority');
  });

  test('Cass herself dying, enchanted, brings the Aura back to the target', () => {
    // A board where Cass carries the Aura.
    const b = scenario({ seats: 3 }).define(CASS).define(BEAR_B).define(BOOST);
    b.seat(0)
      .hand(BOLT)
      .battlefield('Mountain', { count: 2 })
      .battlefield(CASS.name, { label: 'cass' })
      .battlefield(BEAR_B.name)
      .battlefield(BOOST.name, { attachedTo: 'cass' })
      .library(...FILLER);
    b.seat(1).library(...FILLER);
    b.seat(2).library(...FILLER);
    // Cass is 4/3 with +1/+0: Lightning Bolt kills her.
    const h = b.at('precombatMain', { active: 0, turn: 3 }).build();
    h.act(0).cast(BOLT).targets(['cass']).pay();
    h.passAll();
    // Bear B is the only creature left to target, so the engine chooses it.
    h.passAll();
    h.act(0).chooseCards(BOOST.name);
    h.expect.zone(CASS.name, 'graveyard', { seat: 0 });
    h.expect.attached(BOOST.name, BEAR_B.name);
  });

  test('a creature that was neither enchanted nor equipped: the ability does not trigger', () => {
    const g = start({ onBearA: [] });
    bolt(g, 'a');
    g.expect.zone(BEAR_A.name, 'graveyard', { seat: 0 });
    g.expect.stack([]);
  });

  test('a creature an opponent controls dying, enchanted or equipped, does not trigger it', () => {
    const b = scenario({ seats: 3 }).define(CASS).define(FOE).define(BOOST).define(BLADE);
    b.seat(0)
      .hand(BOLT)
      .battlefield('Mountain', { count: 2 })
      .battlefield(CASS.name)
      .library(...FILLER);
    b.seat(1)
      .battlefield(FOE.name, { label: 'foe' })
      .battlefield(BOOST.name, { attachedTo: 'foe' })
      .battlefield(BLADE.name, { attachedTo: 'foe' })
      .library(...FILLER);
    b.seat(2).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(BOLT).targets(['foe']).pay();
    g.passAll();
    g.expect.zone(FOE.name, 'graveyard', { seat: 1 });
    g.expect.stack([]);
  });
});
