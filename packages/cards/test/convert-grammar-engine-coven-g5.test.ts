// Coven Counters deck, group G5: Leinore, Autumn Sovereign, Kyler, Sigardian Emissary, Heron's Grace Champion and Death's Presence, read from their real Oracle text (no override)
// and run by the engine. The CR text was not available here: the numbers are those the engine's comments cite.
// Pins: CR 608.2c (an instruction reads the game as it resolves: "Then if" after a counter sees the new powers), CR 603.4 (intervening if is not this: the coven test of Leinore is a
// "Then if" of the effect), CR 208.1 (power), CR 122.1 (counters), CR 613.4c (a bonus that follows the counters), CR 611.2c (a group effect of a resolving ability fixes its set),
// CR 603.10a and 608.2h (a dies trigger reads the creature as it last existed on the battlefield), CR 115.1 (a trigger's target is chosen as it goes on the stack).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const LEINORE = real('Leinore, Autumn Sovereign');
const KYLER = real('Kyler, Sigardian Emissary');
const CHAMPION = real("Heron's Grace Champion");
const PRESENCE = real("Death's Presence");
const FILLER = Array.from({ length: 12 }, () => 'Forest');
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const KNIGHT = 'Youthful Knight';
const ACE = 'Fencing Ace';
const SPIDER = 'Giant Spider';
const mine = (name: string) => ({ name, zone: 'battlefield' as const, seat: 0 as const });

describe('every card is valid', () => {
  test.each([LEINORE, KYLER, CHAMPION, PRESENCE] as readonly CardDefinition[])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('Leinore, Autumn Sovereign', () => {
  const game = (...others: string[]) => {
    const b = scenario({ seats: 3 })
      .define(LEINORE)
      .seat(0)
      .library(...FILLER)
      .hand('Plains')
      .battlefield('Leinore, Autumn Sovereign');
    for (const [i, name] of others.entries()) b.battlefield(name, { label: `c${i}` });
    return b
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  };

  const toCombat = (g: ReturnType<typeof game>, target: string | null) => {
    g.advanceTo('beginningOfCombat');
    if (target !== null) g.act(0).chooseTargets(target);
    g.passAll();
  };

  test('the counter makes a third power and the card is drawn', () => {
    // Powers 0 and 2 and 2 before: two different. A counter on one Bears: 0, 2 and 3.
    const g = game(BEARS, BEARS);
    toCombat(g, 'c0');
    g.expect.counters('c0', { '+1/+1': 1 });
    g.expect.handSize(0, 2);
    g.expect.invariants();
  });

  test('"Then if" reads the powers after the counter, not before', () => {
    // Powers 0, 1 and 2 before (three different); the counter on the 1-power creature makes 0, 2 and 2: two powers.
    const g = game(ELVES, BEARS);
    toCombat(g, 'c0');
    g.expect.counters('c0', { '+1/+1': 1 });
    g.expect.handSize(0, 1);
  });

  test('up to one target: with no target there is no counter, and the powers decide the draw', () => {
    const g = game(ELVES, BEARS);
    g.advanceTo('beginningOfCombat');
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.counters('c0', {});
    g.expect.handSize(0, 2);
  });

  test('two powers are not enough', () => {
    const g = game(SPIDER);
    toCombat(g, 'c0');
    g.expect.counters('c0', { '+1/+1': 1 });
    g.expect.handSize(0, 1);
  });

  test('it does not trigger on an opponent turn', () => {
    const g = scenario()
      .define(LEINORE)
      .seat(0)
      .library(...FILLER)
      .battlefield('Leinore, Autumn Sovereign', BEARS)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('beginningOfCombat');
    g.expect.stack([]);
  });
});

describe('Kyler, Sigardian Emissary', () => {
  const game = () =>
    scenario({ seats: 3 })
      .define(KYLER)
      .seat(0)
      .library(...FILLER)
      .hand(ACE)
      .battlefield('Kyler, Sigardian Emissary', KNIGHT, BEARS, 'Plains', 'Plains')
      .seat(1)
      .library(...FILLER)
      .battlefield(KNIGHT, { label: 'theirs' })
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('the first ability is a counter on Kyler for another Human that enters', () => {
    const g = game();
    g.act(0).cast(ACE).pay();
    g.passAll();
    g.expect.counters(mine('Kyler, Sigardian Emissary'), { '+1/+1': 1 });
  });

  test('other Humans you control get +1/+1 for each counter; Kyler, other types and opposing Humans do not', () => {
    const g = game();
    g.expect.pt(mine(KNIGHT), 2, 1);
    g.act(0).cast(ACE).pay();
    g.passAll();
    g.expect.pt(mine(KNIGHT), 3, 2);
    g.expect.pt(mine(ACE), 2, 2);
    g.expect.pt(mine('Kyler, Sigardian Emissary'), 3, 3);
    g.expect.pt(mine(BEARS), 2, 2);
    g.expect.pt({ name: KNIGHT, zone: 'battlefield', seat: 1 }, 2, 1);
  });

  test('every kind of counter counts, not only +1/+1', () => {
    const g = scenario()
      .define(KYLER)
      .seat(0)
      .library(...FILLER)
      .battlefield('Kyler, Sigardian Emissary', { counters: { charge: 2, '+1/+1': 1 } })
      .battlefield(KNIGHT)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(mine(KNIGHT), 5, 4);
  });
});

describe("Heron's Grace Champion", () => {
  const game = () =>
    scenario({ seats: 3 })
      .define(CHAMPION)
      .seat(0)
      .library(...FILLER)
      .hand("Heron's Grace Champion")
      .battlefield(KNIGHT, BEARS, 'Plains', 'Plains', 'Forest', 'Forest')
      .seat(1)
      .library(...FILLER)
      .battlefield(KNIGHT, { label: 'theirs' })
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('other Humans you control get +1/+1 and lifelink; the Champion, other types and opposing Humans do not', () => {
    const g = game();
    g.act(0).cast("Heron's Grace Champion").pay();
    g.passAll();
    g.expect.pt(mine(KNIGHT), 3, 2);
    g.expect.pt(mine("Heron's Grace Champion"), 3, 3);
    g.expect.pt(mine(BEARS), 2, 2);
    g.expect.pt({ name: KNIGHT, zone: 'battlefield', seat: 1 }, 2, 1);
    g.expect.derived(mine(KNIGHT), { keywords: ['firstStrike', 'lifelink'] });
  });

  test('the effect ends at the end of the turn', () => {
    const g = game();
    g.act(0).cast("Heron's Grace Champion").pay();
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt(mine(KNIGHT), 2, 1);
  });
});

describe("Death's Presence", () => {
  const game = () =>
    scenario({ seats: 3 })
      .define(PRESENCE)
      .seat(0)
      .library(...FILLER)
      .hand('Lightning Bolt')
      .battlefield("Death's Presence", BEARS, 'Serra Angel', 'Mountain')
      .seat(1)
      .library(...FILLER)
      .battlefield(ELVES, { label: 'theirs' })
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('X counters, X the power the creature had on the battlefield (a pumped creature)', () => {
    const g = scenario({ seats: 3 })
      .define(PRESENCE)
      .seat(0)
      .library(...FILLER)
      .hand('Lightning Bolt')
      .battlefield(BEARS, { counters: { '+1/+1': 1 } })
      .battlefield("Death's Presence", 'Serra Angel', 'Mountain')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0)
      .cast('Lightning Bolt', { targets: [mine(BEARS)] })
      .pay();
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    const counters = (name: string) =>
      Object.values(g.object(mine(name)).counters).reduce((a, b) => a + b, 0);
    // The Bears were 3/3 with a counter: Serra Angel gets three counters.
    expect(counters('Serra Angel')).toBe(3);
  });

  test('a creature an opponent controls dying gives nothing', () => {
    const g = game();
    g.act(0)
      .cast('Lightning Bolt', { targets: [{ name: ELVES, zone: 'battlefield', seat: 1 }] })
      .pay();
    g.passAll();
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.counters(mine('Serra Angel'), {});
    g.expect.counters(mine(BEARS), {});
  });
});

describe('what stays unread', () => {
  const read = (typeLine: string, text: string) =>
    parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Reader',
        typeLine,
        manaCost: '{1}',
        power: '1',
        toughness: '1',
        oracleText: text,
      }),
    ).support.status;

  test('"the creature that died" is read only in a dies trigger', () => {
    const dies =
      'Whenever a creature you control dies, put X +1/+1 counters on target creature you control, where X is the power of the creature that died.';
    expect(read('Enchantment', dies)).toBe('supported');
    expect(read('Enchantment', dies.replace('dies', 'enters'))).toBe('unsupported');
  });
});
