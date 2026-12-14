// "You may sacrifice up to three Zombies. When you sacrifice one or more Zombies this way, each opponent sacrifices that many creatures of their choice." (a creature whose enters
// trigger sacrifices a chosen number, none up to the limit, and creates a reflexive ability when at least one was sacrificed.)
// Pins: CR 701.21a (the player chooses which of their own permanents to sacrifice; up to a number means none, some or all up to it), CR 603.12 (the reflexive triggered ability is
// created only when the first part did what it says, goes on the stack, and may be responded to), CR 608.2c ("that many" is the number sacrificed this way), CR 101.4 (the opponents
// choose in turn order, the active player first), CR 701.21a and 608.2d (a player with fewer creatures than the number sacrifices all of them).
// Cards are SYNTHETIC and built in this file; the test pins the engine primitives (`ChooseSelector.upTo` for a sacrifice, `reflexive.ifThisWay` `sacrificed`), not a card.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { type ScenarioGame, scenario } from '../src/testing/index';

const ROTTER = 'SYNTHETIC Rot Glutton';
const ZOMBIE = 'SYNTHETIC Test Zombie';
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const ELVES = 'Llanowar Elves';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const SACRIFICE_UP_TO_THREE: Effect = {
  kind: 'sacrifice',
  objects: {
    kind: 'choose',
    filter: { types: ['creature'], subtypes: ['Zombie'] },
    count: 3,
    upTo: true,
  },
};

const EACH_OPPONENT_THAT_MANY: Effect = {
  kind: 'sacrifice',
  objects: {
    kind: 'choose',
    filter: { types: ['creature'] },
    count: { kind: 'thisWay', what: 'sacrificed' },
  },
  player: { kind: 'eachOpponent' },
};

const rotter = (effects: readonly Effect[]) =>
  singleFace({
    name: ROTTER,
    manaCost: ['4', 'B'],
    types: ['creature'],
    subtypes: ['Zombie', 'Horror'],
    colors: ['B'],
    colorIdentity: ['B'],
    power: 4,
    toughness: 5,
    oracleText:
      'SYNTHETIC: when this enters, a sacrifice of up to three Zombies, then a reflexive edict.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: { kind: 'sequence', effects },
      },
    ],
  });

const CARD = rotter([
  { kind: 'may', effect: SACRIFICE_UP_TO_THREE },
  { kind: 'reflexive', ifThisWay: 'sacrificed', effect: EACH_OPPONENT_THAT_MANY },
]);

const zombie = singleFace({
  name: ZOMBIE,
  manaCost: ['B'],
  types: ['creature'],
  subtypes: ['Zombie'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 2,
  toughness: 2,
  oracleText: 'SYNTHETIC vanilla Zombie.',
});

type Builder = ReturnType<typeof scenario>;

/** How many cards named `name` the seat owns in `zone`. */
function count(g: ScenarioGame, name: string, zone: 'battlefield' | 'graveyard', seat: number) {
  return Object.values(g.state.objects).filter(
    (o) => o.zone === zone && o.owner === seat && derive(g.state, o).name === name,
  ).length;
}

/** Three seats: seat 0 casts the creature with three Zombies in play; seats 1 and 2 hold the given creatures. */
function threeSeats(
  seat1: (b: Builder) => Builder,
  seat2: (b: Builder) => Builder,
  card = CARD,
  zombies = 3,
) {
  const base: Builder = scenario({ seats: 3 })
    .define(card)
    .define(zombie)
    .seat(0)
    .life(20)
    .library(...FILLER)
    .hand(ROTTER)
    .battlefield('Swamp', { count: 5 });
  const withZombies = Array.from({ length: zombies }).reduce<Builder>(
    (b, _, i) => b.battlefield(ZOMBIE, { label: `z${i}` }),
    base,
  );
  const first = withZombies
    .seat(1)
    .life(20)
    .library(...FILLER);
  const one = seat1(first)
    .seat(2)
    .life(20)
    .library(...FILLER);
  return seat2(one).at('precombatMain', { active: 0 }).build();
}

describe('validation of the new shapes', () => {
  test('the card is valid', () => {
    expect(validateCard(CARD)).toEqual([]);
  });

  test('upTo on a sacrifice choice needs a count and is not any number', () => {
    const noCount = rotter([
      {
        kind: 'sacrifice',
        objects: { kind: 'choose', filter: { types: ['creature'] }, upTo: true },
      },
    ]);
    expect(validateCard(noCount)).not.toEqual([]);
    const anyNumber = rotter([
      {
        kind: 'sacrifice',
        objects: {
          kind: 'choose',
          filter: { types: ['creature'] },
          count: 2,
          anyNumber: true,
          upTo: true,
        },
      },
    ]);
    expect(validateCard(anyNumber)).not.toEqual([]);
  });

  test('a reflexive ability that counts the sacrifice needs a sacrifice before it', () => {
    const none = rotter([
      { kind: 'may', effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
      { kind: 'reflexive', ifThisWay: 'sacrificed', effect: EACH_OPPONENT_THAT_MANY },
    ]);
    expect(validateCard(none)).not.toEqual([]);
  });

  test('"that many" outside the reflexive ability of a sacrifice is refused', () => {
    expect(validateCard(rotter([EACH_OPPONENT_THAT_MANY]))).not.toEqual([]);
  });
});

describe('sacrifice up to N, then the reflexive edict (CR 701.21a, 603.12)', () => {
  const lone =
    (label: string, name = BEARS) =>
    (b: Builder) =>
      b.battlefield(name, { label });

  test('sacrificing two of three Zombies makes each of the two opponents sacrifice two creatures', () => {
    const g = threeSeats(
      (b) =>
        b
          .battlefield(BEARS, { label: 'bears1' })
          .battlefield(SPIDER, { label: 'spider1' })
          .battlefield(ELVES, { label: 'elves1' }),
      (b) =>
        b
          .battlefield(BEARS, { label: 'bears2' })
          .battlefield(SPIDER, { label: 'spider2' })
          .battlefield(ELVES, { label: 'elves2' }),
    );
    g.act(0).cast(ROTTER, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents('z0', 'z1');
    expect(count(g, ZOMBIE, 'graveyard', 0)).toBe(2);
    expect(count(g, ZOMBIE, 'battlefield', 0)).toBe(1);
    // The reflexive ability is on the stack, and players may respond before anyone sacrifices (ruling 2021-09-24).
    expect(g.state.stack).toHaveLength(1);
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.passAll();
    // CR 101.4: the opponents choose in turn order from the active player, then everything is sacrificed at once.
    g.expect.pending('choosePermanent', 1);
    g.act(1).choosePermanents('bears1', 'elves1');
    g.expect.pending('choosePermanent', 2);
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.act(2).choosePermanents('spider2', 'elves2');
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 2 });
    g.expect.zone(ELVES, 'graveyard', { seat: 2 });
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });

  test('an opponent who has fewer creatures than the number sacrifices all of them', () => {
    const g = threeSeats(lone('bears1'), (b) =>
      b
        .battlefield(SPIDER, { label: 'spider2' })
        .battlefield(ELVES, { label: 'elves2' })
        .battlefield(BEARS, { label: 'bears2' }),
    );
    g.act(0).cast(ROTTER, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).choosePermanents('z0', 'z1', 'z2');
    g.passAll();
    // Seat 1 has one creature: it goes without a choice. Seat 2 has exactly three: all go.
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 2 });
    g.expect.zone(ELVES, 'graveyard', { seat: 2 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.invariants();
  });

  test('choosing none after saying yes creates no reflexive ability', () => {
    const g = threeSeats(lone('bears1'), lone('spider2', SPIDER));
    g.act(0).cast(ROTTER, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).choosePermanents();
    expect(g.state.stack).toHaveLength(0);
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 2 });
    g.expect.zone(ZOMBIE, 'battlefield', { seat: 0 });
  });

  test('declining the offer sacrifices nothing and creates no reflexive ability', () => {
    const g = threeSeats(lone('bears1'), lone('spider2', SPIDER));
    g.act(0).cast(ROTTER, { pay: true });
    g.passAll();
    g.act(0).decline();
    expect(g.state.stack).toHaveLength(0);
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });

  test('the limit is a maximum: choosing four of four Zombies is refused', () => {
    const g = threeSeats(lone('bears1'), lone('spider2', SPIDER), CARD, 4);
    g.act(0).cast(ROTTER, { pay: true });
    g.passAll();
    g.act(0).accept();
    expect(() => g.act(0).choosePermanents('z0', 'z1', 'z2', 'z3')).toThrow();
  });

  test('the creature itself is a Zombie and can be sacrificed to its own ability', () => {
    const g = threeSeats(lone('bears1'), lone('spider2', SPIDER), CARD, 0);
    g.act(0).cast(ROTTER, { pay: true });
    g.passAll();
    g.act(0).accept();
    // One candidate: a choice of none or the one (up to three, but only one exists).
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents(ROTTER);
    g.expect.zone(ROTTER, 'graveyard', { seat: 0 });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 2 });
  });
});
