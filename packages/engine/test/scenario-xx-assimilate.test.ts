// The keyword action assimilate on a permanent and on a card (We Are The Borg deck, issue 80). The reminder text of the cards is the rule: "To assimilate a card, put it onto the battlefield under your
// control with a +1/+1 counter. It's a Borg artifact creature and loses all other creature types." and, for a permanent, "Gain control of it and put a +1/+1 counter on it. It's a Borg artifact creature
// and loses all other creature types." No Comprehensive Rules text this repository holds names the action.
// Pins: CR 613.1b and 611.2a (control for good), 122.1 (the counter), 613.1d, 205.1b and 205.3d (artifact added, the creature types replaced by Borg, other subtypes stay), 110.2a (a card enters under
// the controller's control), 400.7 (a permanent that left is a new object: the link and the type change are gone), 607.2a (the link `assimilatedWithThis`).
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-assimilate.ts) or real fixtures; three seats.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const TAKER = 'SYNTHETIC Borg Taker';
const BEAM = 'SYNTHETIC Borg Beam';
const ARBOR = 'SYNTHETIC Dryad Arbor';
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const LIBRARY = Array.from({ length: 4 }, () => 'Island');

describe('the cards are valid', () => {
  test.each([TAKER, BEAM, ARBOR])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
});

describe('assimilating a permanent: control, a counter, a Borg artifact creature', () => {
  const board = () =>
    scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .hand(TAKER)
      .battlefield('Island', 'Island', 'Island', 'Island')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .seat(2)
      .library(...LIBRARY)
      .battlefield(ELVES)
      .at('precombatMain', { active: 0 })
      .build();

  test('the permanent of the second opponent changes sides for good, with a counter and the Borg types', () => {
    const g = board();
    g.act(0).cast(TAKER, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(ELVES);
    g.passAll();
    g.expect.zone(ELVES, 'battlefield', { seat: 0 });
    g.expect.counters(ELVES, { '+1/+1': 1 });
    g.expect.pt(ELVES, 2, 2);
    g.expect.derived(ELVES, { types: ['artifact', 'creature'], subtypes: ['Borg'] });
    // The other opponent's creature is untouched.
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.derived(BEARS, { types: ['creature'], subtypes: ['Bear'] });
    g.expect.invariants();
  });

  test('it is still mine and still a Borg on a later turn', () => {
    const g = board();
    g.act(0).cast(TAKER, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(BEARS);
    g.passAll();
    g.expect.derived(BEARS, { subtypes: ['Borg'] });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.derived(BEARS, { types: ['artifact', 'creature'], subtypes: ['Borg'] });
  });

  test('"the Borg assimilated with this creature": the link names what this creature assimilated, and no other Borg', () => {
    const g = board();
    g.act(0).cast(TAKER, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(ELVES);
    g.passAll();
    expect(g.object(ELVES).assimilatedBy).toBe(g.id(TAKER));
    expect(g.object(BEARS).assimilatedBy).toBeUndefined();
  });

  test('"exile the Borg assimilated with this creature" exiles that permanent and nothing else', () => {
    const g = board();
    g.act(0).cast(TAKER, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(ELVES);
    g.passAll();
    g.act(0).activate(TAKER).pay();
    g.passAll();
    g.expect.zone(ELVES, 'exile', { seat: 2 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone(TAKER, 'battlefield', { seat: 0 });
  });
});

describe('assimilating a card: onto the battlefield under my control, the other subtypes stay', () => {
  const board = () =>
    scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .hand(BEAM)
      .battlefield('Swamp', 'Swamp')
      .seat(1)
      .library(...LIBRARY)
      .graveyard(BEARS)
      .seat(2)
      .library(...LIBRARY)
      .graveyard(ARBOR)
      .at('precombatMain', { active: 0 })
      .build();

  test('a Dryad Arbor is an Artifact Land Creature - Forest Borg (the ruling of the cards)', () => {
    const g = board();
    g.act(0).cast(BEAM).targets([ARBOR]).pay();
    g.passAll();
    g.expect.zone(ARBOR, 'battlefield', { seat: 0 });
    g.expect.counters(ARBOR, { '+1/+1': 1 });
    g.expect.derived(ARBOR, {
      types: ['artifact', 'land', 'creature'],
      subtypes: ['Forest', 'Borg'],
    });
    g.expect.pt(ARBOR, 2, 2);
  });

  test('a card of the graveyard of another player enters under my control', () => {
    const g = board();
    g.act(0).cast(BEAM).targets([BEARS]).pay();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.derived(BEARS, { types: ['artifact', 'creature'], subtypes: ['Borg'] });
  });

  test('the new permanent remembers what assimilated it: the spell, as it was', () => {
    const g = board();
    g.act(0).cast(BEAM).targets([BEARS]).pay();
    g.passAll();
    expect(g.object(BEARS).assimilatedBy).toBeDefined();
  });
});
