// Tyranid Swarm deck, counters group: the real Oracle text of Broodlord ("When ~ enters, distribute X +1/+1 counters among any number of other target creatures you control."), of Clamavus ("Each creature you control gets +1/+1 for each +1/+1 counter on it.") and Tyranid Prime ("Other creatures you control
// have evolve."), and the real Oracle text of Death's Presence ("Whenever a creature you control dies, put X +1/+1 counters on target creature you control, where X is the
// power of the creature that died."), read from the golden corpus and run by the engine. Ruling (Scryfall 2012-10-01, unverified against the CR text, which is absent here): X is the power
// of the creature as it last existed on the battlefield. Only the engine reads: no card is special-cased.
import type { ChosenTarget } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parseOnly } from './convert-grammar-helpers';
import { syntheticCard as storedCard } from './convert-helpers';

const PRESENCE = real("Death's Presence");

const creature = (name: string, power: string, toughness: string) => {
  const imported = parseOnly(
    storedCard({ name, typeLine: 'Creature — Bear', manaCost: '{1}', power, toughness }),
  );
  expect(imported.support.status).toBe('supported');
  return imported.definition;
};

describe("Death's Presence: the words name the creature of a dies trigger only", () => {
  test.each([
    'Whenever a creature enters, put X +1/+1 counters on target creature you control, where X is the power of the creature that died.',
    'At the beginning of your upkeep, put X +1/+1 counters on target creature you control, where X is the power of the creature that died.',
  ])('%s is not read', (text) => {
    const imported = parseOnly(
      storedCard({ name: 'SYNTHETIC Mimic', typeLine: 'Enchantment', oracleText: text }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe("Death's Presence", () => {
  const OGRE = creature('SYNTHETIC Ogre', '3', '3');
  const WALL = creature('SYNTHETIC Wall', '0', '5');
  const OTHER = creature('SYNTHETIC Watcher', '1', '1');

  const board = () =>
    scenario()
      .define(PRESENCE)
      .define(OGRE)
      .define(WALL)
      .define(OTHER)
      .seat(0)
      .hand('Murder')
      .library('Swamp', { count: 6 })
      .battlefield(PRESENCE.name, OGRE.name, OTHER.name, 'Swamp', 'Swamp', 'Swamp')
      .seat(1)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();

  test('X is the power of the creature that died, not of the target (CR 608.2h)', () => {
    const g = board();
    g.act(0).cast('Murder', { targets: [OGRE.name], pay: true });
    g.passAll();
    g.passAll();
    g.expect.counters(OTHER.name, { '+1/+1': 3 });
    g.expect.invariants();
  });

  test('a creature with 0 power puts no counters', () => {
    const g = scenario()
      .define(PRESENCE)
      .define(WALL)
      .define(OTHER)
      .seat(0)
      .hand('Murder')
      .library('Swamp', { count: 6 })
      .battlefield(PRESENCE.name, WALL.name, OTHER.name, 'Swamp', 'Swamp', 'Swamp')
      .seat(1)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast('Murder', { targets: [WALL.name], pay: true });
    g.passAll();
    g.passAll();
    g.expect.counters(OTHER.name, {});
  });
});

describe('Clamavus', () => {
  const CLAMAVUS = real('Clamavus');
  const BEARS = 'Grizzly Bears';

  test('each creature you control gets +1/+1 for each +1/+1 counter on it, its own count (CR 122.1, 613.4c)', () => {
    const g = scenario()
      .define(CLAMAVUS)
      .seat(0)
      .library('Swamp', { count: 6 })
      .battlefield(CLAMAVUS.name)
      .battlefield(BEARS, { counters: { '+1/+1': 2 } })
      .battlefield(BEARS)
      .seat(1)
      .library('Swamp', { count: 6 })
      .battlefield(BEARS, { counters: { '+1/+1': 3 } })
      .at('precombatMain', { active: 0 })
      .build();
    // Clamavus has no counter: 3/3. The first Bears is 2/2 with two counters (4/4) and gets +2/+2. The second has none. The opponent's has three but is not "you control".
    g.expect.pt(CLAMAVUS.name, 3, 3);
    g.expect.pt({ name: BEARS, zone: 'battlefield', seat: 0, nth: 0 }, 6, 6);
    g.expect.pt({ name: BEARS, zone: 'battlefield', seat: 0, nth: 1 }, 2, 2);
    g.expect.pt({ name: BEARS, zone: 'battlefield', seat: 1 }, 5, 5);
  });

  test('counters of another kind do not count, and Clamavus counts its own counters', () => {
    const g = scenario()
      .define(CLAMAVUS)
      .seat(0)
      .library('Swamp', { count: 6 })
      .battlefield(CLAMAVUS.name, { counters: { '+1/+1': 1 } })
      .battlefield(BEARS, { counters: { '-1/-1': 1 } })
      .seat(1)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    // Clamavus 3/3 with one +1/+1 counter: 4/4, then +1/+1 for that counter. Bears has only a -1/-1 counter: 1/1, no bonus.
    g.expect.pt(CLAMAVUS.name, 5, 5);
    g.expect.pt(BEARS, 1, 1);
  });
});

describe('Tyranid Prime', () => {
  const PRIME = real('Tyranid Prime');
  const BEARS = 'Grizzly Bears';
  const SPIDER = 'Giant Spider';

  test('other creatures you control have evolve, and so does the Prime itself (printed): each compares the 2/4 that enters with itself', () => {
    const g = scenario()
      .define(PRIME)
      .seat(0)
      .hand(SPIDER)
      .library('Forest', { count: 6 })
      .battlefield(PRIME.name, BEARS, 'Forest', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .library('Forest', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SPIDER, { pay: true });
    g.passAll();
    g.expect.pending('orderTriggers', 0);
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    // The Prime (0/4) has less power than the 2/4; the Bears (2/2) have less toughness: both evolve once. The Spider (2/4) has evolve too and compares with itself: nothing.
    g.expect.counters(PRIME.name, { '+1/+1': 1 });
    g.expect.counters(BEARS, { '+1/+1': 1 });
    g.expect.counters(SPIDER, {});
  });
});

describe('Broodlord', () => {
  const BROOD = real('Broodlord');
  const BEARS = 'Grizzly Bears';

  const game = (xCost: number) =>
    scenario()
      .define(BROOD)
      .seat(0)
      .hand(BROOD.name)
      .library('Forest', { count: 6 })
      .battlefield(BEARS, { label: 'first' })
      .battlefield(BEARS, { label: 'second' })
      .battlefield(...Array.from({ length: 4 + xCost }, () => 'Forest'))
      .seat(1)
      .library('Forest', { count: 6 })
      .battlefield(BEARS, { label: 'theirs' })
      .at('precombatMain', { active: 0 })
      .build();

  type Game = ReturnType<typeof game>;
  const divide = (g: Game, picks: readonly (readonly [string, number])[]) =>
    g.act(0).try.action({
      kind: 'chooseTargets',
      targets: picks.map(
        ([label, share]): ChosenTarget => ({
          kind: 'object',
          id: g.id(label),
          specId: 't1',
          share,
        }),
      ),
    });

  test('the trigger divides the X the spell was cast with (CR 107.3m, 601.2d): only my other creatures can be chosen, never Broodlord', () => {
    const g = game(4);
    g.act(0).cast(BROOD.name, { x: 4, pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`pending is ${d?.kind}`);
    const spec = d.specs[0];
    expect(spec?.divide).toBe(4);
    const ids = (spec?.legal ?? []).map((t) => (t.kind === 'object' ? t.id : -1)).sort();
    expect(ids).toEqual([g.id('first'), g.id('second')].sort());
    expect(
      divide(g, [
        ['first', 3],
        ['second', 1],
      ]).ok,
    ).toBe(true);
    g.passAll();
    // Ravenous (CR 702.156a): the Broodlord has its own X counters besides.
    g.expect.counters('first', { '+1/+1': 3 });
    g.expect.counters('second', { '+1/+1': 1 });
    g.expect.counters('theirs', {});
    g.expect.counters(BROOD.name, { '+1/+1': 4 });
    g.expect.invariants();
  });

  test('a division that does not add up to X is refused', () => {
    const g = game(4);
    g.act(0).cast(BROOD.name, { x: 4, pay: true });
    g.passAll();
    expect(divide(g, [['first', 2]]).ok).toBe(false);
    expect(
      divide(g, [
        ['first', 3],
        ['second', 2],
      ]).ok,
    ).toBe(false);
  });

  test('with X = 0 the trigger has nothing to divide', () => {
    const g = game(0);
    g.act(0).cast(BROOD.name, { x: 0, pay: true });
    g.passAll();
    g.expect.counters('first', {});
    g.expect.counters(BROOD.name, {});
  });
});
