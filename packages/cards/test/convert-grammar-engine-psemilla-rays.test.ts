// Psemilla deck (issue 1165): Oppressive Rays. The REAL Oracle text goes through the grammar as a card with no override and is played through applyAction at a table of three.
// Pins: CR 508.1d and 508.1h (the enchanted creature pays {3} to attack, whatever it attacks), CR 509.1c and 509.1d (it pays {3} to block; the other blockers do not),
// CR 601.2f and 602.2b (its activated abilities cost {3} more, whoever controls the Aura), CR 605.1a (a mana ability is an activated ability: it costs {3} more too).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const BEARS = 'Grizzly Bears'; // 2/2
const ELVES = 'Llanowar Elves'; // {T}: Add {G}
const LIBRARY = ['Island', 'Island', 'Island'] as const;
const plains = (n: number) => Array.from({ length: n }, () => 'Plains');

describe('Oppressive Rays', () => {
  const rays = real('Oppressive Rays');

  test('the card is valid', () => {
    expect(validateCard(rays)).toEqual([]);
  });

  /** Seat 0 has a Bears with seat 1's Rays on it, and `lands`; seat 0 is at its declaration of attackers. */
  const attacking = (lands: number) => {
    const g = scenario({ seats: 3 })
      .define(rays)
      .seat(0)
      .battlefield(BEARS, { label: 'held' })
      .battlefield(...plains(lands))
      .library(...LIBRARY)
      .seat(1)
      .battlefield(rays.name, { attachedTo: 'held' })
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    return g;
  };

  test('the enchanted creature attacks the other opponent only once its controller pays {3}', () => {
    const short = attacking(2);
    expect(
      short.act(0).try.declareAttackers([{ attacker: 'held', target: { player: 2 } }]).ok,
    ).toBe(false);
    const g = attacking(3);
    g.act(0).attack('held', { player: 2 });
    g.expect.pending('payMana', 0);
    g.act(0).payAuto();
    expect(g.state.combat?.attackers.map((a) => a.object)).toEqual([g.id('held')]);
    g.expect.invariants();
  });

  test('the enchanted creature blocks only once its controller pays {3}; another creature blocks for free', () => {
    const blockers = (lands: number) => {
      const g = scenario({ seats: 3 })
        .define(rays)
        .seat(0)
        .battlefield(BEARS, { label: 'a' })
        .battlefield(BEARS, { label: 'b' })
        .library(...LIBRARY)
        .seat(1)
        .battlefield(BEARS, { label: 'held' })
        .battlefield(ELVES, { label: 'elf' })
        .battlefield(...plains(lands))
        .library(...LIBRARY)
        .seat(2)
        .battlefield(rays.name, { attachedTo: 'held' })
        .library(...LIBRARY)
        .at('precombatMain', { active: 0 })
        .build();
      g.advanceTo('declareAttackers', { attack: false });
      g.act(0).declareAttackers([
        { attacker: 'a', target: { player: 1 } },
        { attacker: 'b', target: { player: 1 } },
      ]);
      g.advanceTo('declareBlockers');
      return g;
    };
    // The Elves block without tapping, so with one Plains the mana is two: not enough.
    const short = blockers(1);
    expect(short.act(1).try.declareBlockers([{ blocker: 'held', attacker: 'a' }]).ok).toBe(false);
    short.act(1).declareBlockers([{ blocker: 'elf', attacker: 'a' }]);
    expect(short.state.combat?.blocks.map((b) => b.blocker)).toEqual([short.id('elf')]);
    const g = blockers(3);
    g.act(1).declareBlockers([
      { blocker: 'held', attacker: 'a' },
      { blocker: 'elf', attacker: 'b' },
    ]);
    const d = g.state.pending;
    if (d?.kind !== 'payMana') throw new Error(`expected payMana, got ${d?.kind}`);
    expect(d.totalCost).toEqual(['3']);
    g.act(1).payAuto();
    expect(g.state.combat?.blocks).toHaveLength(2);
  });

  test("the enchanted Elves' mana ability costs {3} more: three Plains pay it, and its {G} casts a second Elves", () => {
    const elves = (lands: number) =>
      scenario({ seats: 3 })
        .define(rays)
        .seat(0)
        .battlefield(ELVES, { label: 'held' })
        .battlefield(...plains(lands))
        .hand(ELVES)
        .library(...LIBRARY)
        .seat(1)
        .battlefield(rays.name, { attachedTo: 'held' })
        .library(...LIBRARY)
        .seat(2)
        .library(...LIBRARY)
        .at('precombatMain', { active: 0 })
        .build();
    const none = elves(0);
    expect(none.act(0).try.tapForMana('held').ok).toBe(false);
    expect(() => none.act(0).cast(ELVES, { pay: true })).toThrow();
    const g = elves(3);
    g.act(0).cast(ELVES, { pay: true });
    g.expect.tapped('held', true);
    g.expect.invariants();
  });
});
