// Eldrazi Unbound deck (issue 130), group D: counters, amounts and conditions. Pins: CR 614.12 (a permanent's "enters with" replacement looks at the game without it), CR 109.4 (the
// most creatures one player controls, whichever player), CR 702.33d (a kicked spell), CR 122.6 (counters it enters with), CR 602.5b (an activation restriction is read as the ability is
// activated), CR 402.1 (the hand). Cards are SYNTHETIC (src/cards/fixtures/synthetic-eldrazi-counters.ts).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const JOURNAL = 'SYNTHETIC Crowd Journal';
const CONSTRUCT = 'SYNTHETIC Kicked Construct';
const ODD = 'SYNTHETIC Odd Land';
const WRECKAGE = 'SYNTHETIC Empty-Hand Land';
const BEAR = 'Grizzly Bears';
/** `n` copies of a card name, for `battlefield`. */
const many = (name: string, n: number): string[] => Array.from({ length: n }, () => name);
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

describe('the cards are valid', () => {
  test.each([JOURNAL, CONSTRUCT, ODD, WRECKAGE])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
});

describe('validation of the new fields', () => {
  const plain = (extra: object) =>
    singleFace({
      name: 'SYNTHETIC Plain Counters',
      manaCost: ['2'],
      types: ['artifact'],
      colors: [],
      colorIdentity: [],
      oracleText: 'test',
      abilities: [
        {
          kind: 'replacement',
          replacement: { kind: 'entersWithCounters', counter: 'page', count: 1, ...extra },
        },
      ],
    });

  test('"if it was kicked" needs a kicker on the face (CR 702.33d)', () => {
    expect(JSON.stringify(validateCard(plain({ onlyIfKicked: true })))).toContain('kicker');
  });

  test('onlyIfKicked is true or absent', () => {
    expect(JSON.stringify(validateCard(plain({ onlyIfKicked: false })))).toContain('onlyIfKicked');
  });
});

describe('"enters with a number of counters equal to the greatest number of creatures a player controls" (CR 614.12, 109.4)', () => {
  test('the most creatures any one player controls, an opponent here', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand(JOURNAL)
      .battlefield(...many('Plains', 2), BEAR)
      .seat(1)
      .battlefield(BEAR, BEAR, BEAR)
      .seat(2)
      .battlefield(BEAR, BEAR)
      .build();
    g.act(0).cast(JOURNAL, { pay: true });
    g.passAll();
    g.expect.counters(JOURNAL, { suspect: 3 });
  });

  test('the controller counts too: the most is one of their own creatures', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand(JOURNAL)
      .battlefield(...many('Plains', 2), ...many(BEAR, 4))
      .seat(1)
      .battlefield(BEAR)
      .seat(2)
      .battlefield(BEAR, BEAR)
      .build();
    g.act(0).cast(JOURNAL, { pay: true });
    g.passAll();
    g.expect.counters(JOURNAL, { suspect: 4 });
  });

  test('the creatures of a third opponent count, not only the next player', () => {
    const g = scenario({ seats: 4 })
      .seat(0)
      .hand(JOURNAL)
      .battlefield(...many('Plains', 2))
      .seat(1)
      .battlefield(BEAR)
      .seat(2)
      .battlefield(BEAR)
      .seat(3)
      .battlefield(BEAR, BEAR, BEAR, BEAR, BEAR)
      .build();
    g.act(0).cast(JOURNAL, { pay: true });
    g.passAll();
    g.expect.counters(JOURNAL, { suspect: 5 });
  });

  test('with no creature anywhere it enters with none', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand(JOURNAL)
      .battlefield(...many('Plains', 2))
      .build();
    g.act(0).cast(JOURNAL, { pay: true });
    g.passAll();
    g.expect.counters(JOURNAL, {});
  });
});

describe('"If this creature was kicked, it enters with a counter for each nonbasic land your opponents control" (CR 702.33d, 122.6)', () => {
  const table = () =>
    scenario({ seats: 3 })
      .seat(0)
      .hand(CONSTRUCT)
      .battlefield(...many('Plains', 7), ODD)
      .seat(1)
      .battlefield(ODD, ODD, 'Plains')
      .seat(2)
      .battlefield(ODD, 'Plains', 'Plains')
      .build();

  test('kicked: one counter for each nonbasic land of every opponent, its own lands left out', () => {
    const g = table();
    g.act(0).cast(CONSTRUCT, { kicked: true, pay: true });
    g.passAll();
    g.expect.counters(CONSTRUCT, { '+1/+1': 3 });
  });

  test('not kicked: no counters', () => {
    const g = table();
    g.act(0).cast(CONSTRUCT, { kicked: false, pay: true });
    g.passAll();
    g.expect.counters(CONSTRUCT, {});
  });

  test('put onto the battlefield without being cast: no counters', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(CONSTRUCT)
      .seat(1)
      .battlefield(ODD)
      .build();
    g.expect.counters(CONSTRUCT, {});
  });

  test('kicked with no nonbasic land among the opponents: no counters', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand(CONSTRUCT)
      .battlefield(...many('Plains', 7))
      .seat(1)
      .battlefield('Plains')
      .build();
    g.act(0).cast(CONSTRUCT, { kicked: true, pay: true });
    g.passAll();
    g.expect.counters(CONSTRUCT, {});
  });
});

describe('"Activate only if you have no cards in hand" (CR 602.5b, 402.1)', () => {
  const lands = () =>
    scenario()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(WRECKAGE, ODD, ODD, ODD)
      .seat(1)
      .library(...LIBRARY);

  test('with cards in hand it is not offered, and activating it is refused', () => {
    const g = lands().seat(0).hand('Plains').build();
    const r = g.act(0).try.activate(WRECKAGE, { ability: 1 });
    expect(r.ok).toBe(false);
  });

  test('with an empty hand it draws a card', () => {
    const g = lands().build();
    g.expect.handSize(0, 0);
    g.act(0).activate(WRECKAGE, { ability: 1 }).pay();
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test("an opponent's empty hand does not matter, only the controller's", () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .hand('Plains')
      .battlefield(WRECKAGE, ODD, ODD, ODD)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .build();
    const r = g.act(0).try.activate(WRECKAGE, { ability: 1 });
    expect(r.ok).toBe(false);
  });
});
