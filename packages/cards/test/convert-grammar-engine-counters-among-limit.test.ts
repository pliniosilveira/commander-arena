// "When ~ enters, put two +1/+1 counters on target creature. When you do, destroy up to one target creature with mana value less than or equal to the number of counters among permanents
// you control." read through the grammar and played through applyAction (Dimension X Pizzasaur; CR 603.12, 122.1, 202.3, 608.2b, 115.1). SYNTHETIC card only: the wording is that of the
// real card with the name replaced by ~.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears'; // mana value 2
const SPIDER = 'Giant Spider'; // mana value 4
const LIBRARY = Array.from({ length: 8 }, () => 'Forest');

describe('"... destroy up to one target creature with mana value less than or equal to the number of counters among permanents you control."', () => {
  const saur = parsed(
    'SYNTHETIC Parsed Saur',
    'Creature — Dinosaur',
    'When ~ enters, put two +1/+1 counters on target creature. When you do, destroy up to one target creature with mana value less than or equal to the number of counters among permanents you control.',
    { manaCost: '{3}{G}', power: '2', toughness: '2', colors: ['G'] },
  );

  const board = (
    mine: readonly (string | { name: string; counters: Record<string, number> })[],
    theirSpiderCounters = 0,
  ) => {
    const b = scenario({ seats: 3 })
      .define(saur)
      .seat(0)
      .library(...LIBRARY)
      .hand(saur.name)
      .pool('CCCG');
    for (const card of mine) {
      if (typeof card === 'string') b.battlefield(card);
      else b.battlefield(card.name, { counters: card.counters });
    }
    return b
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .battlefield(
        SPIDER,
        theirSpiderCounters === 0 ? {} : { counters: { '+1/+1': theirSpiderCounters } },
      )
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
  };

  /** The names of the creatures the pending targets decision offers. */
  const offered = (g: ReturnType<typeof board>) => {
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    return (d.specs[0]?.legal ?? []).map((t) => {
      if (t.kind !== 'object') return '?';
      const card = g.state.objects[t.id]?.card;
      const inst = card === null || card === undefined ? undefined : g.state.cards[card];
      return inst === undefined ? '?' : (g.state.definitions[inst.definition]?.name ?? '?');
    });
  };

  test('the two counters just put count: with no others the limit is 2, so the mana value 2 creature is a target and the mana value 4 one is not', () => {
    const g = board([]);
    g.act(0).cast(saur.name, { pay: true });
    g.passAll();
    // The first target (the creature that gets the counters): the Pizzasaur itself is the only one of the controller's, any creature may be chosen.
    g.act(0).chooseTargets(saur.name);
    g.passAll();
    g.expect.counters(saur.name, { '+1/+1': 2 });
    const names = offered(g);
    expect(names).toContain(BEARS);
    expect(names).not.toContain(SPIDER);
  });

  test('counters already on other permanents you control count too: with two more the limit is 4 and the Spider can be chosen', () => {
    const g = board([{ name: 'Llanowar Elves', counters: { '+1/+1': 2 } }]);
    g.act(0).cast(saur.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(saur.name);
    g.passAll();
    expect(offered(g)).toContain(SPIDER);
    g.act(0).chooseTargets(SPIDER);
    g.passAll();
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('the limit counts the counters of permanents you control only, not an opponent’s', () => {
    const g = board([], 3); // three counters on the opponent's Spider must not raise the limit above the 2 just put
    g.act(0).cast(saur.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(saur.name);
    g.passAll();
    expect(offered(g)).not.toContain(SPIDER);
    expect(g.find({ name: SPIDER, zone: 'battlefield', seat: 1 })).toHaveLength(1);
  });
});
