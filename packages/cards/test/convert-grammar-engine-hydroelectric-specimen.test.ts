// Hydroelectric Specimen // Hydroelectric Laboratory (top-1000 commander cards, group G1), the REAL card of the golden corpus imported through the grammar only and played through
// applyAction. "Flash. When this creature enters, you may change the target of target instant or sorcery spell with a single target to this creature." The new target must be legal;
// when it is not, the target stays as it is.
// Pins: CR 115.7a (an effect that changes a target changes it only to another legal target, else it is unchanged), CR 115.9a (a spell "with a single target" has one target),
// CR 608.2b (a spell that has left the stack is no longer a legal target of the ability), CR 603.5 (an optional triggered ability is decided as it resolves), CR 702.16b (protection
// from a colour: can't be targeted by a spell of that colour), CR 702.36 (Flash: cast with priority at instant speed), CR 712.11b (an MDFC is cast as the face chosen).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const SPECIMEN = real('Hydroelectric Specimen // Hydroelectric Laboratory');
const TWO_TARGETS = parsed(
  'SYNTHETIC Twin Spark',
  'Instant',
  '~ deals 1 damage to target creature and 1 damage to target player.',
  { manaCost: '{R}', colors: ['R'] },
);
const NONBLUE_KILL = parsed('SYNTHETIC Pale Blade', 'Instant', 'Destroy target nonblue creature.', {
  manaCost: '{R}',
  colors: ['R'],
});
const RED_BEAR = parsed('SYNTHETIC Red Bear', 'Creature — Bear', '', {
  manaCost: '{1}{R}',
  power: '2',
  toughness: '2',
  colors: ['R'],
});

const SEAT0_LANDS = ['Island', 'Island', 'Island'] as const;

/** Seat 1 casts a spell of its own at the table of `seats`; seat 0 holds Specimen with three Islands and has priority after seats 1 (and 2) passed. */
const table = (seats: number, spell: string, cast: (g: ReturnType<typeof base>) => void) => {
  const g = base(seats, spell);
  cast(g);
  // The caster passes, then the next player in turn order, until seat 0 has priority again.
  g.act(1).pass();
  if (seats > 2) g.act(2).pass();
  if (seats > 3) g.act(3).pass();
  return g;
};

const base = (seats: number, spell: string) => {
  const b = scenario({ seats })
    .define(SPECIMEN)
    .define(TWO_TARGETS)
    .define(NONBLUE_KILL)
    .define(RED_BEAR)
    .seat(0)
    .hand(SPECIMEN.name)
    .battlefield(...SEAT0_LANDS, 'Grizzly Bears')
    .library('Island', { count: 8 })
    .seat(1)
    .hand(spell)
    .battlefield('Mountain', 'Mountain')
    .library('Island', { count: 8 });
  for (let s = 2; s < seats; s += 1) {
    b.seat(s as 2 | 3)
      .battlefield('Plains')
      .library('Island', { count: 8 });
  }
  return b.at('precombatMain', { active: 1, turn: 3 }).build();
};

describe('Hydroelectric Specimen', () => {
  test('the creature face reads as a flash creature with an optional change of the target to itself', () => {
    const creature = SPECIMEN.faces[0];
    expect(creature?.abilities).toContainEqual({ kind: 'keyword', keyword: { kind: 'flash' } });
    const trigger = creature?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: { kind: 'changeTarget', object: { kind: 'target' }, to: { kind: 'this' } },
      optional: true,
    });
  });

  test('a Lightning Bolt aimed at a player is redirected to the Specimen, which survives it (three seats)', () => {
    const g = table(3, 'Lightning Bolt', (t) =>
      t.act(1).cast('Lightning Bolt', { targets: [{ player: 2 }], pay: true }),
    );
    g.act(0).cast(SPECIMEN.name, { pay: true });
    g.passAll();
    // The creature spell resolved, its trigger is on the stack above the Bolt.
    // The only legal target of the trigger is chosen at once; the question is asked as it resolves (CR 603.5).
    expect(g.state.pending?.kind).toBe('confirmOptional');
    g.act(0).accept();
    g.passAll();
    g.expect.life(2, 40);
    g.expect.damage(SPECIMEN.name, 3);
    g.expect.zone(SPECIMEN.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('declining leaves the target as it was', () => {
    const g = table(3, 'Lightning Bolt', (t) =>
      t.act(1).cast('Lightning Bolt', { targets: [{ player: 2 }], pay: true }),
    );
    g.act(0).cast(SPECIMEN.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('confirmOptional');
    g.act(0).decline();
    g.passAll();
    g.expect.life(2, 37);
    g.expect.damage(SPECIMEN.name, 0);
  });

  test('a spell with two targets is no legal target of the ability: the trigger has nothing to target', () => {
    const g = table(2, TWO_TARGETS.name, (t) =>
      t
        .act(1)
        .cast(TWO_TARGETS.name, { targets: [{ name: 'Grizzly Bears' }, { player: 0 }], pay: true }),
    );
    g.act(0).cast(SPECIMEN.name, { pay: true });
    g.passAll();
    // The ability could not be put on the stack (no legal target), so nothing is asked.
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    g.passAll();
    g.expect.damage(SPECIMEN.name, 0);
    g.expect.life(0, 39);
    g.expect.damage('Grizzly Bears', 1);
  });

  test('a creature spell is no instant or sorcery: nothing to target', () => {
    const g = table(2, RED_BEAR.name, (t) => t.act(1).cast(RED_BEAR.name, { pay: true }));
    g.act(0).cast(SPECIMEN.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    g.expect.zone(RED_BEAR.name, 'battlefield', { seat: 1 });
  });

  test('a new target that is not legal leaves the target as it is (CR 115.7a): a nonblue creature spell cannot be pointed at the blue Specimen', () => {
    const g = table(2, NONBLUE_KILL.name, (t) =>
      t.act(1).cast(NONBLUE_KILL.name, { targets: [{ name: 'Grizzly Bears' }], pay: true }),
    );
    g.act(0).cast(SPECIMEN.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('confirmOptional');
    g.act(0).accept();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.zone(SPECIMEN.name, 'battlefield', { seat: 0 });
  });
});
