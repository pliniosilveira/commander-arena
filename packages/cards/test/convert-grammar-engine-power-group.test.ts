// Two cards that count powers (Quantum Quandrix deck, issue 188, group B): the REAL Oracle text of Golden Ratio and Primal Empathy (the corpus's golden.jsonl) goes through the grammar as a
// card with no override and is played through applyAction, with the boards of three seats where the count of players matters. Pins: CR 208.1 (power; a creature has a different power when its power
// is not equal), CR 608.2c (an instruction that depends on the game as it runs: "if ... otherwise"), CR 608.2d (the choice of the creature that gets the counter is made as the ability resolves),
// CR 122.1 (counters), CR 202.3 (the greatest of a stat is read among every permanent of the kind: a tie counts for each controller of one of them).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const RATIO = real('Golden Ratio');
const EMPATHY = real('Primal Empathy');

/** Everyone passes priority until the ability on the stack has resolved or asks its controller to choose. */
function resolveTop(g: ReturnType<typeof scenario>['build'] extends () => infer G ? G : never) {
  for (let i = 0; i < 4 && g.state.stack.length > 0 && g.state.pending?.kind === 'priority'; i++) {
    g.pass();
  }
}

const ELVES = 'Llanowar Elves'; // 1/1
const BEARS = 'Grizzly Bears'; // 2/2
const SPIDER = 'Giant Spider'; // 2/4
const ANGEL = 'Serra Angel'; // 4/4
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('the real cards are valid', () => {
  test.each([RATIO, EMPATHY])('%s', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('the grammar lowers the wording to the engine nodes', () => {
  test('Golden Ratio draws one card for each different power among the creatures you control', () => {
    expect(JSON.stringify(RATIO.faces[0]?.spell)).toContain(
      '"count":{"kind":"differentPowersAmong","filter":{"types":["creature"],"controller":"you"}}',
    );
  });

  test('Primal Empathy: draw if you control the greatest power, otherwise a counter on a creature you choose', () => {
    expect(EMPATHY.faces[0]?.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'upkeep', whose: 'you' },
        effect: {
          kind: 'conditional',
          condition: { kind: 'controlsGreatest', filter: { types: ['creature'] }, stat: 'power' },
          effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
          else: {
            kind: 'sequence',
            effects: [
              {
                kind: 'chooseObjects',
                id: 'm1',
                filter: { types: ['creature'], controller: 'you' },
                count: 1,
                exactly: true,
              },
              {
                kind: 'addCounters',
                objects: { kind: 'chosen', id: 'm1' },
                counter: '+1/+1',
                count: 1,
              },
            ],
          },
        },
      },
    ]);
  });
});

describe('Golden Ratio is played (a card for each different power)', () => {
  const draws = (mine: readonly string[], theirs: readonly string[] = []) => {
    const g = scenario()
      .define(RATIO)
      .seat(0)
      .hand(RATIO.name)
      .battlefield('Forest', 'Forest', 'Island', ...mine)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(...theirs)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(RATIO.name, { pay: true });
    g.passAll();
    return g;
  };

  test('powers 1, 2 and 4 are three different powers: three cards', () => {
    draws([ELVES, BEARS, ANGEL]).expect.handSize(0, 3);
  });

  test('two creatures with the same power count once: 2, 2 and 1 are two cards', () => {
    draws([BEARS, SPIDER, ELVES]).expect.handSize(0, 2);
  });

  test('no creature: no card', () => {
    draws([]).expect.handSize(0, 0);
  });

  test("only the creatures its controller controls count, whatever the number of opponents' creatures", () => {
    const g = scenario({ seats: 3 })
      .define(RATIO)
      .seat(0)
      .hand(RATIO.name)
      .battlefield('Forest', 'Forest', 'Island', BEARS)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(ANGEL)
      .library(...LIBRARY)
      .seat(2)
      .battlefield(ELVES)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(RATIO.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
  });
});

describe('Primal Empathy is played (the greatest power among creatures on the battlefield)', () => {
  /** Seat 0's upkeep of turn 3, with the boards given; the trigger is on the stack. */
  const upkeep = (
    mine: readonly string[],
    theirs: readonly string[] = [],
    third: readonly string[] | undefined = undefined,
  ) => {
    let b = scenario({ seats: third === undefined ? 2 : 3 })
      .define(EMPATHY)
      .seat(0)
      .battlefield(EMPATHY.name, ...mine)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(...theirs)
      .library(...LIBRARY);
    if (third !== undefined)
      b = b
        .seat(2)
        .battlefield(...third)
        .library(...LIBRARY);
    const g = b.at('postcombatMain', { active: third === undefined ? 1 : 2, turn: 2 }).build();
    g.advanceTo('upkeep', { turn: 'next' });
    return g;
  };

  test('you control the creature with the greatest power: you draw a card, no counter', () => {
    const g = upkeep([ANGEL, BEARS], [SPIDER]);
    resolveTop(g);
    g.expect.handSize(0, 1);
    g.expect.counters({ name: ANGEL, seat: 0 }, {});
  });

  test('the greatest power is shared by your creature and an opponent’s: you draw a card', () => {
    const g = upkeep([BEARS], [SPIDER]);
    resolveTop(g);
    g.expect.handSize(0, 1);
  });

  test('an opponent has the greatest power: no card, and you choose the creature that gets the +1/+1 counter as the ability resolves', () => {
    const g = upkeep([BEARS, ELVES], [ANGEL]);
    resolveTop(g);
    expect(g.state.pending?.kind).toBe('choosePermanent');
    g.act(0).choosePermanents({ name: ELVES, seat: 0 });
    g.expect.handSize(0, 0);
    g.expect.counters({ name: ELVES, seat: 0 }, { '+1/+1': 1 });
    g.expect.counters({ name: BEARS, seat: 0 }, {});
  });

  test('the creature that gets the counter is chosen from your creatures only', () => {
    const g = upkeep([BEARS], [ANGEL], [SPIDER]);
    resolveTop(g);
    g.act(0).choosePermanents({ name: BEARS, seat: 0 });
    g.expect.counters({ name: BEARS, seat: 0 }, { '+1/+1': 1 });
    g.expect.handSize(0, 0);
  });

  test('a creature of a third seat with the greatest power is no better for you than an opponent’s', () => {
    const g = upkeep([ANGEL], [BEARS], [ANGEL]);
    resolveTop(g);
    g.expect.handSize(0, 1);
  });

  test('you control no creature: you do nothing, and you draw no card when there is none at all', () => {
    const g = upkeep([], []);
    resolveTop(g);
    g.expect.handSize(0, 0);
    g.expect.stack([]);
  });

  test('you control no creature and an opponent does: no card and no counter', () => {
    const g = upkeep([], [ANGEL]);
    resolveTop(g);
    g.expect.handSize(0, 0);
    g.expect.counters({ name: ANGEL, seat: 1 }, {});
  });
});
