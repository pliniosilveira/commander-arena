// The statics and equipment group of the Dungeons of Death deck (issue 184), on the SYNTHETIC cards of `src/cards/fixtures/synthetic-dod-statics.ts` and real fixtures.
// Pins: CR 608.2d, 701.21a, 101.4 (each player keeps one nonland permanent of each type named and sacrifices the other nonland permanents; a land is neither chosen nor sacrificed),
// CR 602.5b, 503.1 ("Activate only during your upkeep"), CR 613.1d, 613.1f, 205.1a, 205.3g (a permanent that is "a Treasure artifact": its card types and artifact types replaced,
// its supertypes kept, its abilities lost and the mana ability given), CR 611.2b (an effect "for as long as this artifact remains tapped" ends, for good, as it untaps), CR 613.11
// (the restrictions are not abilities), CR 509.1b, 205.4d ("can't be blocked except by legendary creatures").
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { attackedGame, canBlock } from './restriction-helpers';

const HULK = 'SYNTHETIC Culling Hulk';
const RELIC_LAND = 'SYNTHETIC Relic Land';
const RELIC = 'SYNTHETIC Gisa Relic';
const DRAGON = 'SYNTHETIC Upkeep Dragon';
const PRISON = 'SYNTHETIC Treasure Prison';
const BLADE = 'SYNTHETIC Costly Blade';
const ROD = 'SYNTHETIC Holding Rod';
const PATHLIGHTER = 'SYNTHETIC Pathlighter';
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const ANGEL = 'Serra Angel';
const ISAMARU = 'Isamaru, Hound of Konda';
const LIFEGAINER = 'SYNTHETIC Each Upkeep Lifegainer';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('the cards are valid', () => {
  test.each([HULK, RELIC_LAND, DRAGON, PRISON, ROD, PATHLIGHTER])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
});

const names = (g: ScenarioGame, seat: 0 | 1): string[] =>
  Object.values(g.state.objects)
    .filter((o) => o.zone === 'battlefield' && o.controller === seat)
    .map((o) => {
      const card = o.card === null ? undefined : g.state.cards[o.card];
      return card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
    })
    .sort();

const decision = (g: ScenarioGame) => {
  const d = g.state.pending;
  if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
  return d;
};

describe('each player keeps an artifact, a creature, an enchantment and a planeswalker among their nonland permanents', () => {
  test('the players choose in turn order; the other nonland permanents are sacrificed; lands stay and an artifact land is never the artifact', () => {
    const g = scenario()
      .seat(0)
      .hand(HULK)
      .battlefield('Plains', { count: 5 })
      .battlefield(BEARS, RELIC_LAND)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS, SPIDER, RELIC, RELIC_LAND, 'Forest')
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(HULK, { pay: true });
    g.passAll();
    g.passAll();
    // Seat 0: the Hulk is the only artifact (the artifact land is not offered), kept without a question; the creatures are the Hulk and the bears.
    let d = decision(g);
    expect(d.seat).toBe(0);
    expect(d.spare).toEqual({ player: 0, type: 'creature', own: true });
    expect(d.legal).toHaveLength(2);
    g.act(0).choosePermanents({ name: HULK, seat: 0 });
    // Seat 1: the relic is the only artifact; the creatures are the bears and the spider.
    d = decision(g);
    expect(d.seat).toBe(1);
    expect(d.spare).toEqual({ player: 1, type: 'creature', own: true });
    g.act(1).choosePermanents({ name: SPIDER, seat: 1 });
    g.passAll();
    expect(names(g, 0)).toEqual(
      [HULK, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', RELIC_LAND].sort(),
    );
    expect(names(g, 1)).toEqual(['Forest', RELIC, RELIC_LAND, SPIDER].sort());
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });
});

describe('"Activate only during your upkeep" (CR 602.5b, 503.1)', () => {
  const game = (step: 'upkeep' | 'precombatMain', active: 0 | 1) =>
    scenario()
      .seat(0)
      .graveyard(DRAGON)
      .battlefield('Plains', { count: 5 })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .at(step, { active, turn: 3 })
      .build();

  test('in its owner’s upkeep it returns the card to the hand', () => {
    const g = game('upkeep', 0);
    g.act(0).activate(DRAGON, { pay: true });
    g.passAll();
    g.expect.zone(DRAGON, 'hand', { seat: 0 });
  });

  test('not in the main phase, and not in another player’s upkeep', () => {
    for (const [step, active] of [
      ['precombatMain', 0],
      ['upkeep', 1],
    ] as const) {
      const g = game(step, active);
      const r = g.act(0).try.activate(DRAGON);
      expect(r.ok, `${step} of seat ${active}`).toBe(false);
      g.expect.zone(DRAGON, 'graveyard', { seat: 0 });
    }
  });
});

describe('the enchanted permanent is a Treasure artifact with the mana ability and nothing else (CR 613.1d, 613.1f, 205.1a)', () => {
  test('a legendary creature: no longer a creature, keeps its supertype, loses its creature types and abilities, and makes mana by sacrificing itself', () => {
    const g = scenario()
      .seat(0)
      .battlefield(PRISON, { attachedTo: ISAMARU })
      .library(...LIBRARY)
      .seat(1)
      .battlefield(ISAMARU)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.expect.derived(ISAMARU, {
      types: ['artifact'],
      supertypes: ['legendary'],
      subtypes: ['Treasure'],
      keywords: [],
    });
    g.act(1).tapForMana(ISAMARU, { color: 'G' });
    g.expect.pool(1, 'G');
    g.expect.zone(ISAMARU, 'graveyard', { seat: 1 });
    g.passAll();
    g.expect.zone(PRISON, 'graveyard', { seat: 0 });
  });

  test('a creature with keywords loses them; an Equipment loses its artifact type for Treasure', () => {
    const g = scenario()
      .seat(0)
      .battlefield(ANGEL, { label: 'angel' })
      .battlefield(BLADE, { label: 'blade' })
      .battlefield(PRISON, { attachedTo: 'angel', label: 'p1' })
      .battlefield(PRISON, { attachedTo: 'blade', label: 'p2' })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.expect.derived('angel', { types: ['artifact'], subtypes: ['Treasure'], keywords: [] });
    g.expect.derived('blade', { types: ['artifact'], subtypes: ['Treasure'] });
  });
});

describe('"For as long as this artifact remains tapped, another target permanent loses all abilities and can\'t attack or block" (CR 611.2b)', () => {
  const held = (target = ANGEL) => {
    const g = scenario()
      .seat(0)
      .battlefield(ROD)
      .battlefield('Plains', { count: 4 })
      .library(...LIBRARY)
      .seat(1)
      .battlefield(target)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(ROD, { pay: true, targets: [target] });
    g.passAll();
    return g;
  };

  const effectsOnAngel = (g: ScenarioGame) =>
    g.state.continuousEffects.filter((e) => e.objects.includes(g.id(ANGEL)));

  test('while the artifact stays tapped the permanent has no abilities and can neither attack nor block', () => {
    const g = held();
    g.expect.tapped(ROD, true);
    g.expect.derived(ANGEL, { keywords: [] });
    expect(effectsOnAngel(g)).toHaveLength(3);
    g.advanceTo('declareAttackers', { turn: 'next' });
    g.expect.canAttack(ANGEL, false);
  });

  test('kept tapped in the untap step, it holds on; untapped, the effects end for good', () => {
    const g = held();
    // Seat 1's untap step asks nothing; the walk stops in seat 0's, where the question is.
    g.advanceTo('untap', { turn: 'next' });
    g.expect.step('untap', { active: 0 });
    // Seat 0's untap step: the question of the optional untap. Leave it tapped.
    g.act(0).choose({ kind: 'choosePermanents', objects: [] });
    g.expect.tapped(ROD, true);
    g.expect.derived(ANGEL, { keywords: [] });
    expect(effectsOnAngel(g)).toHaveLength(3);
    // Seat 1's untap step asks nothing; the walk stops in seat 0's, where the question is.
    g.advanceTo('untap', { turn: 'next' });
    g.expect.step('untap', { active: 0 });
    g.act(0).choose({ kind: 'choosePermanents', objects: [g.id(ROD)] });
    g.expect.tapped(ROD, false);
    expect(effectsOnAngel(g)).toEqual([]);
    g.expect.derived(ANGEL, { keywords: ['flying', 'vigilance'] });
    g.expect.invariants();
  });

  test('it ends as the artifact untaps, before the upkeep begins: an "at the beginning of each upkeep" ability of the permanent held triggers then, not while held', () => {
    const g = held(LIFEGAINER);
    const life = g.state.seats[1]?.life ?? 0;
    // Seat 1's upkeep goes by with the ability lost.
    g.advanceTo('untap', { turn: 'next' });
    g.expect.life(1, life);
    g.act(0).choose({ kind: 'choosePermanents', objects: [g.id(ROD)] });
    g.passAll();
    g.expect.life(1, life + 1);
  });
});

describe('"Creatures you control can\'t be blocked except by legendary creatures" (CR 509.1b)', () => {
  test('a legendary creature may block them; a nonlegendary one may not', () => {
    const g = attackedGame([PATHLIGHTER, BEARS], (b) => {
      b.battlefield(ISAMARU, BEARS);
    });
    expect(canBlock(g, ISAMARU, { name: BEARS, seat: 0 })).toBe(true);
    expect(canBlock(g, ISAMARU, PATHLIGHTER)).toBe(true);
    expect(canBlock(g, { name: BEARS, seat: 1 }, { name: BEARS, seat: 0 })).toBe(false);
    expect(canBlock(g, { name: BEARS, seat: 1 }, PATHLIGHTER)).toBe(false);
  });

  test('the creatures of the opponent are not limited', () => {
    const g = scenario()
      .seat(0)
      .battlefield(BEARS)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(PATHLIGHTER)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([BEARS]);
    g.advanceTo('declareBlockers');
    expect(canBlock(g, PATHLIGHTER, BEARS)).toBe(true);
  });
});
