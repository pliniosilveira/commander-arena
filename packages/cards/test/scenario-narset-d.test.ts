// The Narset deck (issue 1149), group D: Flamehold Grappler, Rediscover the Way, Jeskai Devotee and Reverberating Summons, read from the golden corpus through the grammar with no
// override and played with the scenario DSL at tables of three seats. Pins: CR 603.7 (delayed triggered abilities: the next spell copied once; every noncreature spell of the turn, even
// after the Saga is gone), CR 603.3d (the delayed ability's own target), CR 707.10, 707.10c and 707.10f (a copy, new targets, a copy of a permanent spell becomes a token), CR 605.1a,
// 605.3a and 602.5b (a mana ability paid with mana alone, once each turn), CR 603.4 (intervening "if"), CR 205.1b and 613.1d (a type added "in addition to its other types").
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const GRAPPLER = real('Flamehold Grappler');
const REDISCOVER = real('Rediscover the Way');
const DEVOTEE = real('Jeskai Devotee');
const SUMMONS = real('Reverberating Summons');
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('the four cards are fully supported and validate', () => {
  test.each([GRAPPLER, REDISCOVER, DEVOTEE, SUMMONS])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('Flamehold Grappler: copy the next spell you cast this turn', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(GRAPPLER)
      .seat(0)
      .library(...LIBRARY)
      .hand(GRAPPLER.name, BOLT, BOLT, BEARS)
      .battlefield('Island', 'Mountain', 'Plains', 'Mountain', 'Mountain', 'Forest', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  const castGrappler = (g: ReturnType<typeof build>) => {
    g.act(0).cast(GRAPPLER.name, { pay: true });
    // The creature resolves, then its enters trigger.
    g.passAll();
    if (g.state.stack.length > 0) g.passAll();
    g.expect.step('precombatMain', { active: 0 });
    g.expect.zone(GRAPPLER.name, 'battlefield');
    g.expect.stack([]);
  };

  test('the next spell is copied, and the copy may take a new target (CR 707.10c)', () => {
    const g = build();
    castGrappler(g);
    g.act(0).cast({ name: BOLT, nth: 0 }, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.life(2, 37);
  });

  test('only the next spell: the second Bolt is not copied', () => {
    const g = build();
    castGrappler(g);
    g.act(0).cast({ name: BOLT, nth: 0 }, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.act(0).cast({ name: BOLT, nth: 0 }, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 31);
  });

  test('a creature spell is copied too, and the copy becomes a token (CR 707.10f)', () => {
    const g = build();
    castGrappler(g);
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.passAll();
    const bears = g.find({ name: BEARS, zone: 'battlefield' });
    expect(bears).toHaveLength(2);
    expect(bears.filter((b) => b.card === null).length).toBe(1);
  });

  test('the delayed ability ends with the turn', () => {
    const g = build();
    castGrappler(g);
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0 });
    g.act(0).cast({ name: BOLT, nth: 0 }, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 37);
  });
});

describe('Rediscover the Way: III — whenever you cast a noncreature spell this turn, target creature you control gains double strike', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(REDISCOVER)
      .seat(0)
      .library(...LIBRARY)
      .hand(BOLT, BOLT, BEARS)
      .battlefield(REDISCOVER.name, { counters: { lore: 2 } })
      .battlefield(GOBLIN)
      .battlefield('Mountain', 'Mountain', 'Forest', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('upkeep', { active: 0, turn: 3 })
      .build();

  const chapterThree = (g: ReturnType<typeof build>) => {
    g.advanceTo('precombatMain');
    g.passAll();
    g.expect.stack([]);
    // CR 714.4: the Saga is sacrificed once chapter III has resolved; the delayed ability stays (ruling).
    g.expect.zone(REDISCOVER.name, 'graveyard');
  };

  test('each noncreature spell gives the creature double strike, after the Saga is gone', () => {
    const g = build();
    chapterThree(g);
    g.expect.derived(GOBLIN, { keywords: ['haste'] });
    g.act(0).cast({ name: BOLT, nth: 0 }, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.derived(GOBLIN, { keywords: ['haste', 'doubleStrike'] });
    g.expect.life(1, 37);
    g.act(0).cast({ name: BOLT, nth: 0 }, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 34);
    g.expect.derived(GOBLIN, { keywords: ['haste', 'doubleStrike'] });
  });

  test('a creature spell does not trigger it', () => {
    const g = build();
    chapterThree(g);
    const mark = g.mark();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.derived(GOBLIN, { keywords: ['haste'] });
    g.expect.derived(BEARS, { keywords: [] });
    expect(g.eventsSince(mark).some((e) => e.kind === 'abilityTriggered')).toBe(false);
  });

  test('the double strike ends with the turn, and so does the delayed ability', () => {
    const g = build();
    chapterThree(g);
    g.act(0).cast({ name: BOLT, nth: 0 }, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived(GOBLIN, { keywords: ['haste'] });
  });
});

describe('Jeskai Devotee: {1}: Add {U}, {R}, or {W}. Activate only once each turn.', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(DEVOTEE)
      .seat(0)
      .library(...LIBRARY)
      .hand('Unsummon')
      .battlefield(DEVOTEE.name, { fresh: true })
      .battlefield('Mountain', 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('paid from the pool, it makes the chosen color, even while summoning sick, and only once a turn', () => {
    const g = build();
    g.act(0).tapForMana({ name: 'Mountain', nth: 0 });
    g.act(0).tapForMana(DEVOTEE.name, { color: 'U' });
    g.expect.pool(0, 'U');
    g.expect.tapped(DEVOTEE.name, false);
    g.expect.stack([]);
    g.act(0).tapForMana({ name: 'Mountain', nth: 1 });
    const again = g.act(0).try.tapForMana(DEVOTEE.name, { color: 'W' });
    expect(again.ok).toBe(false);
    g.expect.pool(0, 'UR');
  });

  test('auto-pay uses it once: {U} from a Mountain and the Devotee', () => {
    const g = build();
    g.act(0).cast('Unsummon', { targets: [{ name: BEARS, seat: 1 }], pay: true });
    g.expect.stack(['Unsummon']);
    // One Mountain paid the Devotee's {1}; the other is untapped.
    const mountains = g.find({ name: 'Mountain', zone: 'battlefield' });
    expect(mountains.filter((m) => m.tapped).length).toBe(1);
    // The once-each-turn ability is spent: the other Mountain's mana cannot buy a second activation.
    const untapped = mountains.find((m) => !m.tapped);
    if (untapped === undefined) throw new Error('no untapped Mountain');
    g.act(0).tapForMana({ name: 'Mountain', nth: mountains.indexOf(untapped) });
    expect(g.act(0).try.tapForMana(DEVOTEE.name, { color: 'U' }).ok).toBe(false);
    g.expect.pool(0, 'R');
  });

  test('it can be used again on the next turn', () => {
    const g = build();
    g.act(0).tapForMana({ name: 'Mountain', nth: 0 });
    g.act(0).tapForMana(DEVOTEE.name, { color: 'R' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(0).tapForMana({ name: 'Mountain', nth: 0 });
    g.act(0).tapForMana(DEVOTEE.name, { color: 'W' });
    g.expect.pool(0, 'W');
  });
});

describe('Reverberating Summons', () => {
  const build = (active: 0 | 1 = 0) =>
    scenario({ seats: 3 })
      .define(SUMMONS)
      .seat(0)
      .library(...LIBRARY)
      .hand(BOLT, BOLT, 'Mountain')
      .battlefield(SUMMONS.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active, turn: 3 })
      .build();

  test('two spells cast this turn: at the beginning of combat it is a 3/3 Monk creature with haste, still an enchantment', () => {
    const g = build();
    g.act(0).cast({ name: BOLT, nth: 0 }, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).cast({ name: BOLT, nth: 0 }, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.expect.derived(SUMMONS.name, {
      types: ['enchantment', 'creature'],
      subtypes: ['Monk'],
      keywords: ['haste'],
    });
    g.expect.pt(SUMMONS.name, 3, 3);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(SUMMONS.name, { player: 1 });
    g.advanceTo('postcombatMain');
    g.expect.life(1, 31);
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived(SUMMONS.name, { types: ['enchantment'], subtypes: [], keywords: [] });
  });

  test('one spell is not enough (CR 603.4)', () => {
    const g = build();
    g.act(0).cast({ name: BOLT, nth: 0 }, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.expect.derived(SUMMONS.name, { types: ['enchantment'] });
  });

  test("each combat: on an opponent's turn, two instants its controller cast that turn animate it", () => {
    const g = build(1);
    for (const nth of [0, 0]) {
      g.act(1).pass();
      g.act(2).pass();
      g.act(0).cast({ name: BOLT, nth }, { targets: [{ player: 1 }], pay: true });
      g.passAll();
    }
    g.expect.step('precombatMain', { active: 1 });
    g.expect.derived(SUMMONS.name, { types: ['enchantment'] });
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.expect.derived(SUMMONS.name, { types: ['enchantment', 'creature'], subtypes: ['Monk'] });
    g.expect.pt(SUMMONS.name, 3, 3);
  });

  test('{1}{R}, discard your hand, sacrifice it: draw two cards', () => {
    const g = build();
    g.act(0).activate(SUMMONS.name, { pay: true });
    g.passAll();
    g.expect.zone(SUMMONS.name, 'graveyard');
    g.expect.handSize(0, 2);
    expect(g.find({ name: BOLT, zone: 'graveyard' })).toHaveLength(2);
  });
});
