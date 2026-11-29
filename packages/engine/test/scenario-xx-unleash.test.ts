// Unleash (CR 702.98a): "You may have this permanent enter with an additional +1/+1 counter on it" and "This permanent can't block as long as it has a +1/+1 counter on it".
// The first is a static ability applied as the permanent enters (CR 614.12), asked once for each instance (a printed one, or one another permanent gives, like "Other Dogs you
// control have unleash"); the second reads a +1/+1 counter of any origin (the Scryfall ruling of Tesak, Judith's Hellhound: "not just one put on it by the unleash ability"; one put
// on a creature that is already blocking does not remove it from combat). Cards are SYNTHETIC (src/cards/fixtures/synthetic-unleash.ts).
import { describe, expect, test } from 'vitest';
import { applyAction, syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const RAIDER = 'SYNTHETIC Unleash Raider'; // {1}{R} 2/2 Goblin, unleash
const LEADER = 'SYNTHETIC Unleash Pack Leader'; // {3}{R} 3/3 Dog, unleash; other Dogs you control have unleash
const DOG = 'SYNTHETIC Plain Dog'; // {1}{R} 2/2 Dog
const REANIMATOR = 'SYNTHETIC Reanimate Zombie'; // {2}{B}: return target creature card from your graveyard to the battlefield
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

type Builder = ReturnType<typeof scenario>;
type Game = ReturnType<Builder['build']>;

const build = (
  setup: (b: Builder) => void,
  opponent: (b: Builder) => void = () => undefined,
): Game => {
  const b = scenario()
    .seat(0)
    .library(...LIBRARY);
  setup(b);
  const o = b.seat(1).library(...LIBRARY);
  opponent(o);
  return o.build();
};

const counters = (g: Game, card: string, seat = 0) =>
  g.find({ name: card, zone: 'battlefield', seat })[0]?.counters['+1/+1'] ?? 0;

describe('the cards are valid', () => {
  test.each([RAIDER, LEADER, DOG])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
});

describe('the optional counter as it enters (CR 702.98a, 614.12)', () => {
  const raiderGame = () => build((b) => b.hand(RAIDER).battlefield('Mountain', { count: 2 }));

  test('the controller is asked as it enters, before it is on the battlefield: the counter', () => {
    const g = raiderGame();
    g.act(0).cast(RAIDER, { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('expected an option choice');
    expect(d.purpose).toBe('unleash');
    expect(d.options).toEqual(['counter', 'none']);
    g.expect.noObject(RAIDER, { zone: 'battlefield' });
    g.act(0).chooseOption('counter');
    expect(counters(g, RAIDER)).toBe(1);
    g.expect.pt(RAIDER, 3, 3);
    g.expect.invariants();
  });

  test('declining is legal: no counter', () => {
    const g = raiderGame();
    g.act(0).cast(RAIDER, { pay: true });
    g.passAll();
    g.act(0).chooseOption('none');
    expect(counters(g, RAIDER)).toBe(0);
    g.expect.pt(RAIDER, 2, 2);
    g.expect.zone(RAIDER, 'battlefield', { seat: 0 });
  });

  test('an answer that is not an option is refused and the question stays', () => {
    const g = raiderGame();
    g.act(0).cast(RAIDER, { pay: true });
    g.passAll();
    expect(applyAction(g.state, 0, { kind: 'chooseOption', option: 'haste' }).ok).toBe(false);
    g.expect.pending('chooseOption', 0);
  });

  test('a creature without unleash asks nothing', () => {
    const g = build((b) => b.hand(DOG).battlefield('Mountain', { count: 2 }));
    g.act(0).cast(DOG, { pay: true });
    g.passAll();
    g.expect.zone(DOG, 'battlefield', { seat: 0 });
    expect(counters(g, DOG)).toBe(0);
  });

  test('it applies wherever the creature enters from: put onto the battlefield from the graveyard', () => {
    const g = build((b) => b.graveyard(RAIDER).hand(REANIMATOR).battlefield('Swamp', { count: 3 }));
    g.act(0).cast(REANIMATOR, { targets: [RAIDER], pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('counter');
    expect(counters(g, RAIDER)).toBe(1);
  });
});

describe('"Other Dogs you control have unleash" (CR 702.98a, 614.12)', () => {
  test('a Dog entering under the permanent is asked; a creature that is not a Dog is not', () => {
    const g = build((b) =>
      b.hand(DOG, RAIDER).battlefield(LEADER).battlefield('Mountain', { count: 4 }),
    );
    g.act(0).cast(DOG, { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('counter');
    expect(counters(g, DOG)).toBe(1);
    g.act(0).cast(RAIDER, { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0); // its own unleash: one question, not two
    g.act(0).chooseOption('none');
    g.expect.pending('priority', 0);
    expect(counters(g, RAIDER)).toBe(0);
  });

  test('the permanent itself is not given unleash by its own "other" ability: one question for the leader', () => {
    const g = build((b) => b.hand(LEADER).battlefield('Mountain', { count: 4 }));
    g.act(0).cast(LEADER, { pay: true });
    g.passAll();
    g.act(0).chooseOption('counter');
    g.expect.pending('priority', 0);
    expect(counters(g, LEADER)).toBe(1);
  });

  test('a second leader on the battlefield gives a second instance: the Dog is asked twice (CR 702.98a, 702.136b-like)', () => {
    const g = build((b) =>
      b.hand(DOG).battlefield(LEADER, LEADER).battlefield('Mountain', { count: 2 }),
    );
    g.act(0).cast(DOG, { pay: true });
    g.passAll();
    g.act(0).chooseOption('counter');
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('counter');
    expect(counters(g, DOG)).toBe(2);
  });

  test('a Dog of another player does not get unleash from it', () => {
    const g = build(
      (b) => b.battlefield(LEADER),
      (b) => b.hand(DOG).battlefield('Mountain', { count: 2 }).at('precombatMain', { active: 1 }),
    );
    g.act(1).cast(DOG, { pay: true });
    g.passAll();
    g.expect.zone(DOG, 'battlefield', { seat: 1 });
    expect(counters(g, DOG, 1)).toBe(0);
  });
});

describe("can't block as long as it has a +1/+1 counter (CR 702.98a)", () => {
  const attackWith = (g: Game) => {
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS);
    g.advanceTo('declareBlockers');
  };
  const opponentsRaider = (counter: number) => (b: Builder) =>
    b.battlefield(RAIDER, counter > 0 ? { counters: { '+1/+1': counter } } : {}).battlefield(BEARS);

  test('with a +1/+1 counter it cannot block', () => {
    const g = build(
      (b) => b.battlefield(BEARS).at('precombatMain', { active: 0 }),
      opponentsRaider(1),
    );
    attackWith(g);
    g.expect.canBlock(RAIDER, BEARS, false);
  });

  test('without one it can', () => {
    const g = build(
      (b) => b.battlefield(BEARS).at('precombatMain', { active: 0 }),
      opponentsRaider(0),
    );
    attackWith(g);
    g.expect.canBlock(RAIDER, BEARS, true);
  });

  test('the counter may come from anywhere, not only from unleash', () => {
    const g = build(
      (b) => b.battlefield(BEARS).at('precombatMain', { active: 0 }),
      (b) => b.battlefield(RAIDER, { counters: { '+1/+1': 2 } }).battlefield(BEARS),
    );
    attackWith(g);
    g.expect.canBlock(RAIDER, BEARS, false);
  });

  test('a counter of another kind does not stop it', () => {
    const g = build(
      (b) => b.battlefield(BEARS).at('precombatMain', { active: 0 }),
      (b) => b.battlefield(RAIDER, { counters: { '-1/-1': 1 } }).battlefield(BEARS),
    );
    attackWith(g);
    g.expect.canBlock(RAIDER, BEARS, true);
  });

  test('a creature that was given unleash by another permanent also cannot block with a counter', () => {
    const g = build(
      (b) => b.battlefield(BEARS).at('precombatMain', { active: 0 }),
      (b) =>
        b
          .battlefield(LEADER)
          .battlefield(DOG, { counters: { '+1/+1': 1 } })
          .battlefield(BEARS),
    );
    attackWith(g);
    g.expect.canBlock(DOG, BEARS, false);
    g.expect.canBlock(LEADER, BEARS, true);
  });

  test('a creature that has no unleash blocks with a +1/+1 counter', () => {
    const g = build(
      (b) => b.battlefield(BEARS).at('precombatMain', { active: 0 }),
      (b) => b.battlefield(DOG, { counters: { '+1/+1': 1 } }).battlefield(BEARS),
    );
    attackWith(g);
    g.expect.canBlock(DOG, BEARS, true);
  });
});

describe('"Whenever this creature attacks, add {R} for each attacking creature." (CR 508.1k, 106.1)', () => {
  const HOUND = 'SYNTHETIC Attack Mana Hound';

  test('it adds one mana for each attacking creature, itself included', () => {
    const g = build((b) => b.battlefield(HOUND, BEARS).at('precombatMain', { active: 0 }));
    expect(validateCard(syntheticCard(HOUND))).toEqual([]);
    g.advanceTo('declareAttackers');
    g.act(0).attack([HOUND, BEARS]);
    g.passAll();
    g.expect.pool(0, 'RR');
  });

  test('it adds one when it attacks alone', () => {
    const g = build((b) => b.battlefield(HOUND, BEARS).at('precombatMain', { active: 0 }));
    g.advanceTo('declareAttackers');
    g.act(0).attack([HOUND]);
    g.passAll();
    g.expect.pool(0, 'R');
  });
});
