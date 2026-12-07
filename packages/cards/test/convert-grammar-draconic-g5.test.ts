// Draconic Rage deck, group 5 (combat and trigger templates), run as written. Each card is a SYNTHETIC card imported through the grammar (never through a fixture), defined in an engine
// scenario with 3 or 4 seats and played through applyAction. The wording of each text is that of the real card (Desert, Dragonborn Champion, Wulfgar of Icewind Dale), from the card data
// the deck support workflow fetched for the issue; no real card's text is claimed beyond that.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const DESERT = parsed(
  'SYNTHETIC Parsed Desert',
  'Land — Desert',
  '{T}: Add {C}.\n{T}: This land deals 1 damage to target attacking creature. Activate only during the end of combat step.',
);
const CHAMPION = parsed(
  'SYNTHETIC Parsed Champion',
  'Creature — Dragon Warrior',
  'Trample\nWhenever a source you control deals 5 or more damage to a player, draw a card.',
  { manaCost: '{2}{R}{G}', colors: ['R', 'G'], power: '5', toughness: '3' },
);
const WULFGAR = parsed(
  'SYNTHETIC Parsed Wulfgar',
  'Legendary Creature — Human Barbarian',
  'If a creature you control attacking causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.',
  { manaCost: '{3}{R}{G}', colors: ['R', 'G'], power: '4', toughness: '4' },
);
const RALLIER = parsed(
  'SYNTHETIC Parsed Rallier',
  'Creature — Human',
  'Whenever ~ attacks, you gain 1 life.',
  { manaCost: '{1}{W}', colors: ['W'], power: '1', toughness: '1' },
);
const WATCHER = parsed(
  'SYNTHETIC Parsed Watcher',
  'Enchantment',
  'Whenever a creature attacks, you gain 1 life.',
  { manaCost: '{1}{W}', colors: ['W'] },
);
const BIG = parsed('SYNTHETIC Parsed Big', 'Creature — Giant', '', {
  manaCost: '{4}{G}',
  colors: ['G'],
  power: '5',
  toughness: '5',
});
const SMALL = parsed('SYNTHETIC Parsed Small', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  colors: ['G'],
  power: '4',
  toughness: '4',
});
const BURN = parsed('SYNTHETIC Parsed Burn', 'Sorcery', '~ deals 5 damage to target player.', {
  manaCost: '{R}',
  colors: ['R'],
});

const FILLER = ['Plains', 'Plains', 'Plains'] as const;

describe('Desert: "Activate only during the end of combat step."', () => {
  const build = (seats: 3 | 4) => {
    const b = scenario({ seats })
      .define(DESERT)
      .define(BIG)
      .seat(0)
      .life(20)
      .battlefield(BIG.name)
      .library(...FILLER)
      .seat(1)
      .life(20)
      .battlefield(DESERT.name)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .battlefield(DESERT.name)
      .library(...FILLER);
    if (seats === 4)
      b.seat(3)
        .life(20)
        .library(...FILLER);
    return b.at('precombatMain', { active: 0 }).build();
  };

  test.each([3, 4] as const)(
    'with %i seats: any player may use it on an attacking creature, only in the end of combat step',
    (seats) => {
      const g = build(seats);
      g.advanceTo('declareAttackers');
      g.act(0).attack([BIG.name], { player: 1 });
      // Not before the end of combat step, even with an attacking creature (CR 602.5b).
      // The creature is attacking, but the restriction names the end of combat step (CR 602.5b): the activation is refused.
      g.act(0).pass();
      const early = g.act(1).try.activate(DESERT.name, { ability: 1 });
      expect(early.ok).toBe(false);
      expect(early).toMatchObject({ error: expect.stringContaining('condition holds') });
      g.advanceTo('endOfCombat');
      // Seat 0 (the active player) passes priority; seat 1 and then seat 2, players not attacked or attacking alike, each use their own Desert on the attacker.
      g.act(0).pass();
      g.act(1).activate(DESERT.name, { ability: 1, targets: [{ name: BIG.name }], pay: true });
      g.act(1).pass();
      g.act(2).activate(DESERT.name, { ability: 1, targets: [{ name: BIG.name }], pay: true });
      g.passAll();
      g.expect.damage(BIG.name, 2);
      g.expect.invariants();
    },
  );
});

describe('Dragonborn Champion: "Whenever a source you control deals 5 or more damage to a player, draw a card."', () => {
  const build = (seats: 3 | 4, attacker: string, mine: readonly string[] = []) => {
    const b = scenario({ seats })
      .define(CHAMPION)
      .define(BIG)
      .define(SMALL)
      .define(BURN)
      .seat(0)
      .life(20)
      .battlefield(CHAMPION.name, attacker, ...mine)
      .library(...FILLER);
    for (let s = 1; s < seats; s += 1)
      b.seat(s)
        .life(20)
        .library(...FILLER);
    return b.at('precombatMain', { active: 0 }).build();
  };

  test.each([3, 4] as const)('with %i seats: 5 combat damage to a player draws a card', (seats) => {
    const g = build(seats, BIG.name);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: { name: BIG.name }, target: { player: 2 } }]);
    g.advanceTo('endOfCombat');
    g.expect.life(2, 15);
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('4 damage is not enough, and smaller amounts do not add up', () => {
    const g = build(3, SMALL.name);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: { name: SMALL.name }, target: { player: 1 } }]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 16);
    g.expect.handSize(0, 0);
  });

  test('a source an opponent controls does not draw', () => {
    const g = scenario({ seats: 3 })
      .define(CHAMPION)
      .define(BIG)
      .seat(0)
      .life(20)
      .battlefield(CHAMPION.name)
      .library(...FILLER)
      .seat(1)
      .life(20)
      .battlefield(BIG.name)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([{ attacker: { name: BIG.name }, target: { player: 0 } }]);
    g.advanceTo('endOfCombat');
    g.expect.life(0, 15);
    g.expect.handSize(0, 0);
  });

  test('damage that is not combat damage counts too: a spell dealing 5 to a player', () => {
    const g = scenario({ seats: 3 })
      .define(CHAMPION)
      .define(BURN)
      .seat(0)
      .life(20)
      .battlefield(CHAMPION.name, 'Mountain')
      .hand(BURN.name)
      .library(...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BURN.name, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 15);
    g.passAll();
    g.expect.handSize(0, 1);
  });
});

describe('Wulfgar of Icewind Dale: a creature you control attacking causes a trigger an additional time', () => {
  const build = (seats: 3 | 4, active: 0 | 1) => {
    const b = scenario({ seats })
      .define(WULFGAR)
      .define(RALLIER)
      .define(WATCHER)
      .seat(0)
      .life(20)
      .battlefield(WULFGAR.name, WATCHER.name, ...(active === 0 ? [RALLIER.name] : []))
      .library(...FILLER)
      .seat(1)
      .life(20)
      .battlefield(...(active === 1 ? [RALLIER.name] : []))
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER);
    if (seats === 4)
      b.seat(3)
        .life(20)
        .library(...FILLER);
    return b.at('precombatMain', { active }).build();
  };
  const order = (g: ReturnType<typeof build>) => {
    const pending = g.state.pending;
    if (pending?.kind === 'orderTriggers') {
      g.act(pending.seat).orderTriggers(...pending.triggers.map((_t, i) => i));
    }
  };

  test.each([3, 4] as const)(
    'with %i seats: its own attackers trigger every ability twice',
    (seats) => {
      const g = build(seats, 0);
      g.advanceTo('declareAttackers');
      g.act(0).declareAttackers([{ attacker: { name: RALLIER.name }, target: { player: 1 } }]);
      order(g);
      g.passAll();
      g.passAll();
      g.passAll();
      g.passAll();
      // Rallier's own trigger and the Watcher's: 2 + 2.
      g.expect.life(0, 24);
    },
  );

  test('a creature an opponent controls attacking does not double the triggers of the Watcher', () => {
    const g = build(3, 1);
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([{ attacker: { name: RALLIER.name }, target: { player: 2 } }]);
    order(g);
    g.passAll();
    g.passAll();
    // Seat 0's Watcher triggers once for the opponent's creature; Rallier's gain is seat 1's.
    g.expect.life(0, 21);
    g.expect.life(1, 21);
  });
});
