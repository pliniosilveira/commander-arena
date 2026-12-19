// Bloomburrow Frogs: "leave(s) the battlefield without dying" (CR 700.4: "dies" means "is put into a graveyard from the battlefield", so "without dying" is any other zone;
// CR 603.6c, 603.10a: a leaves-the-battlefield ability looks back in time).
// Dour Port-Mage: "Whenever one or more other creatures you control leave the battlefield without dying, draw a card." (a batch, CR 603.2c)
// Three Tree Scribe: "Whenever this creature or another creature you control leaves the battlefield without dying, put a +1/+1 counter on target creature you control." (once each)
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const MAGE = real('Dour Port-Mage');
const SCRIBE = real('Three Tree Scribe');
const BOUNCE = parsed(
  'SYNTHETIC Unsummon',
  'Instant',
  "Return target creature to its owner's hand.",
  {
    manaCost: '{U}',
  },
);
const MURDER = parsed('SYNTHETIC Murder', 'Instant', 'Destroy target creature.', {
  manaCost: '{B}',
});
const EXILE_ALL = parsed('SYNTHETIC Exile Sweep', 'Sorcery', 'Exile all creatures.', {
  manaCost: '{W}',
});
const EXILE_SMALL = parsed(
  'SYNTHETIC Small Sweep',
  'Sorcery',
  'Exile all creatures with power 2 or less.',
  { manaCost: '{W}' },
);
const BIG = parsed('SYNTHETIC Big Frog', 'Creature — Frog', '', {
  manaCost: '{4}',
  power: '4',
  toughness: '4',
});
const LIB = ['Island', 'Island', 'Island', 'Island'];

/** Seat 0 has the card under test, a Grizzly Bears and three lands of each needed colour; the other seats have a Llanowar Elves. */
function table(card: string, seats = 2, hand: readonly string[] = []) {
  let b = scenario({ seats })
    .define(MAGE)
    .define(SCRIBE)
    .define(BOUNCE)
    .define(MURDER)
    .define(EXILE_ALL)
    .seat(0)
    .library(...LIB)
    .hand(...hand)
    .battlefield(card, 'Grizzly Bears', 'Island', 'Island', 'Swamp', 'Plains');
  for (let s = 1; s < seats; s++)
    b = b
      .seat(s)
      .library(...LIB)
      .battlefield('Llanowar Elves');
  return b.build();
}

describe('the lowering', () => {
  test('Dour Port-Mage: a batch of other creatures leaving without dying', () => {
    expect(MAGE.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'leavesBatch',
        withoutDying: true,
        what: { types: ['creature'], controller: 'you', other: true },
      },
    });
  });

  test('Three Tree Scribe: itself or another creature, each leaving without dying', () => {
    const abilities = SCRIBE.faces[0]?.abilities ?? [];
    expect(abilities).toHaveLength(2);
    for (const a of abilities) {
      expect(a).toMatchObject({
        kind: 'triggered',
        trigger: { kind: 'leavesBattlefield', withoutDying: true },
      });
    }
  });
});

describe('Dour Port-Mage', () => {
  test('its own ability returns another creature: the leave draws a card', () => {
    const g = table(MAGE.name);
    g.act(0).activate(MAGE.name, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    // The trigger is on the stack now; it resolves.
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.librarySize(0, 3);
    g.expect.invariants();
  });

  test('a creature that dies draws nothing', () => {
    const g = table(MAGE.name, 2, [MURDER.name]);
    g.act(0).cast(MURDER.name).targets(['Grizzly Bears']).pay();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.stack([]);
    g.expect.librarySize(0, 4);
  });

  test('creatures exiled together, the Mage among them, are one occurrence: one card', () => {
    const g = table(MAGE.name, 2, [EXILE_ALL.name]);
    g.act(0).cast(EXILE_ALL.name).pay();
    g.passAll();
    g.expect.zone(MAGE.name, 'exile', { seat: 0 });
    g.passAll();
    g.expect.librarySize(0, 3);
    g.expect.invariants();
  });

  test('the Mage leaving alone draws nothing ("other")', () => {
    const g = table(MAGE.name, 2, [BOUNCE.name]);
    g.act(0).cast(BOUNCE.name).targets([MAGE.name]).pay();
    g.passAll();
    g.expect.zone(MAGE.name, 'hand', { seat: 0 });
    g.expect.stack([]);
    g.expect.librarySize(0, 4);
  });

  test('with four players an opponent creature bounced draws nothing', () => {
    const g = table(MAGE.name, 4, [BOUNCE.name]);
    g.act(0)
      .cast(BOUNCE.name)
      .targets([{ name: 'Llanowar Elves', seat: 2 }])
      .pay();
    g.passAll();
    g.expect.zone('Llanowar Elves', 'hand', { seat: 2 });
    g.expect.stack([]);
    g.expect.librarySize(0, 4);
  });
});

describe('Three Tree Scribe', () => {
  test('another creature bounced: a +1/+1 counter on a target creature you control', () => {
    const g = table(SCRIBE.name, 2, [BOUNCE.name]);
    g.act(0).cast(BOUNCE.name).targets(['Grizzly Bears']).pay();
    g.passAll();
    // The Scribe is the only creature of seat 0 left: the target is chosen for it.
    g.passAll();
    g.expect.counters(SCRIBE.name, { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('the Scribe itself bounced triggers too (it looks back in time)', () => {
    const g = table(SCRIBE.name, 2, [BOUNCE.name]);
    g.act(0).cast(BOUNCE.name).targets([SCRIBE.name]).pay();
    g.passAll();
    g.passAll();
    g.expect.counters('Grizzly Bears', { '+1/+1': 1 });
  });

  test('a creature that dies does not trigger it', () => {
    const g = table(SCRIBE.name, 2, [MURDER.name]);
    g.act(0).cast(MURDER.name).targets(['Grizzly Bears']).pay();
    g.passAll();
    g.expect.stack([]);
    g.expect.counters(SCRIBE.name, {});
  });

  test('the Scribe and another creature exiled together trigger it once each', () => {
    const g = scenario()
      .define(SCRIBE)
      .define(EXILE_SMALL)
      .define(BIG)
      .seat(0)
      .library(...LIB)
      .hand(EXILE_SMALL.name)
      .battlefield(SCRIBE.name, 'Grizzly Bears', BIG.name, 'Plains')
      .seat(1)
      .library(...LIB)
      .battlefield('Llanowar Elves')
      .build();
    g.act(0).cast(EXILE_SMALL.name).pay();
    g.passAll();
    g.expect.zone(SCRIBE.name, 'exile', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'exile', { seat: 0 });
    // Two triggers (the ruling: once for each creature, itself included), each aimed at the Frog that stayed.
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.counters(BIG.name, { '+1/+1': 2 });
    g.expect.invariants();
  });

  test('an opponent creature bounced does not trigger it (four players)', () => {
    const g = table(SCRIBE.name, 4, [BOUNCE.name]);
    g.act(0)
      .cast(BOUNCE.name)
      .targets([{ name: 'Llanowar Elves', seat: 3 }])
      .pay();
    g.passAll();
    g.expect.stack([]);
    g.expect.counters(SCRIBE.name, {});
  });
});
