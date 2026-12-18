// Dreamdew Entrancer: "When this creature enters, tap up to one target creature and put three stun counters on it. If you control that creature, draw two cards."
// "That creature" is the target, read under the control it has as the instruction is worked out (CR 608.2h, 109.4); stun counters, CR 122.1d. Rulings: an illegal target makes the
// ability do nothing (CR 608.2b); a target already tapped still gets the counters, and its controller still draws.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const ENTRANCER = real('Dreamdew Entrancer');
const BOUNCE = parsed(
  'SYNTHETIC Unsummon',
  'Instant',
  "Return target creature to its owner's hand.",
  {
    manaCost: '{U}',
  },
);
const LIB = ['Island', 'Island', 'Island', 'Island'];
const LANDS = ['Forest', 'Forest', 'Island', 'Island'];

function table(seats = 2) {
  let b = scenario({ seats })
    .define(ENTRANCER)
    .define(BOUNCE)
    .seat(0)
    .library(...LIB)
    .hand(ENTRANCER.name)
    .battlefield('Grizzly Bears', ...LANDS);
  for (let s = 1; s < seats; s++)
    b = b
      .seat(s)
      .library(...LIB)
      .battlefield('Llanowar Elves');
  return b.build();
}

/** Casts the Entrancer and lets it resolve, so its enters trigger asks for its target. */
function castEntrancer(g: ReturnType<typeof table>) {
  g.act(0).cast(ENTRANCER.name).pay();
  g.passAll();
}

describe('Dreamdew Entrancer', () => {
  test('lowers the draw to a test of who controls the target', () => {
    expect(ENTRANCER.faces[0]?.abilities[1]).toMatchObject({
      kind: 'triggered',
      effect: {
        effects: [
          { kind: 'tap' },
          { kind: 'addCounters', counter: 'stun', count: 3 },
          {
            kind: 'conditional',
            condition: {
              kind: 'objectMatches',
              of: { kind: 'target', id: 't1' },
              filter: { controller: 'you' },
            },
            effect: { kind: 'draw', count: 2 },
          },
        ],
      },
    });
  });

  test('your own creature: tapped, three stun counters, and you draw two cards', () => {
    const g = table();
    castEntrancer(g);
    g.act(0).chooseTargets('Grizzly Bears');
    g.passAll();
    g.expect.tapped('Grizzly Bears');
    g.expect.counters('Grizzly Bears', { stun: 3 });
    g.expect.librarySize(0, 2);
    g.expect.invariants();
  });

  test('an opponent creature: tapped and stunned, but no cards (four players)', () => {
    const g = table(4);
    castEntrancer(g);
    g.act(0).chooseTargets({ name: 'Llanowar Elves', seat: 3 });
    g.passAll();
    g.expect.tapped({ name: 'Llanowar Elves', seat: 3 });
    g.expect.counters({ name: 'Llanowar Elves', seat: 3 }, { stun: 3 });
    g.expect.librarySize(0, 4);
    g.expect.librarySize(3, 4);
  });

  test('no target: nothing happens', () => {
    const g = table();
    castEntrancer(g);
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.counters('Grizzly Bears', {});
    g.expect.librarySize(0, 4);
  });

  test('a target that is already tapped still gets the counters, and you still draw', () => {
    const g = scenario()
      .define(ENTRANCER)
      .seat(0)
      .library(...LIB)
      .hand(ENTRANCER.name)
      .battlefield('Grizzly Bears', { tapped: true })
      .battlefield(...LANDS)
      .seat(1)
      .library(...LIB)
      .build();
    castEntrancer(g);
    g.act(0).chooseTargets('Grizzly Bears');
    g.passAll();
    g.expect.tapped('Grizzly Bears');
    g.expect.counters('Grizzly Bears', { stun: 3 });
    g.expect.librarySize(0, 2);
  });

  test('the target gone before it resolves: no counters and no cards', () => {
    const g = scenario()
      .define(ENTRANCER)
      .define(BOUNCE)
      .seat(0)
      .library(...LIB)
      .hand(ENTRANCER.name, BOUNCE.name)
      .battlefield('Grizzly Bears', ...LANDS, 'Island')
      .seat(1)
      .library(...LIB)
      .build();
    castEntrancer(g);
    g.act(0).chooseTargets('Grizzly Bears');
    g.act(0).cast(BOUNCE.name).targets(['Grizzly Bears']).pay();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.passAll();
    g.expect.stack([]);
    g.expect.librarySize(0, 4);
  });
});
