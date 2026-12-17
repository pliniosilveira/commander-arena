// Group "choose any number of target creatures" of the Breed Lethality deck (issue 210): REAL cards of the golden corpus read through the grammar only (no override), defined in an
// engine scenario and played through applyAction on three and four seats: Solidarity of Heroes ("Strive — This spell costs {1}{G} more to cast for each target beyond the first. Choose
// any number of target creatures. Double the number of +1/+1 counters on each of them.", CR 115.1, 601.2c, 601.2f, 701.10, 122.6) and Cauldron of Souls ("{T}: Choose any number of
// target creatures. Each of those creatures gains persist until end of turn.", CR 115.1, 601.2c, 611.2a, 613.1f).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parseOnly, spellCard } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const SOLIDARITY = real('Solidarity of Heroes');
const CAULDRON = real('Cauldron of Souls');
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';

describe('the cards read', () => {
  test.each([SOLIDARITY, CAULDRON])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test('Solidarity of Heroes: a slot of any number of target creatures, their +1/+1 counters doubled', () => {
    expect(SOLIDARITY.card.definition.faces[0]?.spell).toMatchObject({
      targets: [{ id: 't1', anyNumber: true }],
      effect: { kind: 'doubleCounters', objects: { kind: 'target', id: 't1' }, counter: '+1/+1' },
    });
  });

  test('Cauldron of Souls: a tap ability that gives persist to each target until end of turn', () => {
    expect(CAULDRON.card.definition.faces[0]?.abilities[0]).toMatchObject({
      kind: 'activated',
      cost: [{ kind: 'tap' }],
      targets: [{ id: 't1', anyNumber: true }],
      effect: {
        kind: 'grantKeyword',
        objects: { kind: 'target', id: 't1' },
        keyword: { kind: 'persist' },
        duration: 'untilEndOfTurn',
      },
    });
  });
});

describe('the rewrite reads only a sentence that names the chosen group once', () => {
  const read = (text: string) => parseOnly(spellCard('SYNTHETIC Chooser', text)).support.status;

  test('"them" elsewhere in the second sentence is not read', () => {
    expect(
      read(
        'Choose any number of target creatures. Double the number of +1/+1 counters on each of them and tap them.',
      ),
    ).toBe('unsupported');
  });

  test('a group word that is not the chosen one is not read', () => {
    expect(
      read(
        'Choose any number of target creatures. Double the number of +1/+1 counters on each of those lands.',
      ),
    ).toBe('unsupported');
  });

  test('with no "choose" sentence the same words stay unread', () => {
    expect(read('Double the number of +1/+1 counters on each of them.')).toBe('unsupported');
  });
});

describe('Solidarity of Heroes (CR 115.1, 601.2c, 601.2f, 701.10, 122.6)', () => {
  const NAME = SOLIDARITY.golden.name;
  const table = (seats: 3 | 4) => {
    const b = scenario({ seats })
      .define(SOLIDARITY.card.definition)
      .seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .battlefield(BEARS, { counters: { '+1/+1': 2 } })
      .seat(1)
      .library(...FILLER)
      .battlefield(SPIDER, { counters: { '+1/+1': 3 } })
      .seat(2)
      .library(...FILLER)
      .battlefield('Isamaru, Hound of Konda', { counters: { '+1/+1': 1, '-1/-1': 0 } });
    const withFour = seats === 4 ? b.seat(3).library(...FILLER) : b;
    return withFour.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test.each([3, 4] as const)(
    '%i seats: the +1/+1 counters of a creature of each of two players are doubled',
    (seats) => {
      const g = table(seats);
      // {1}{G} for the spell and {1}{G} more for the second target (Strive, CR 601.2f): four of six Forests.
      g.act(0).cast(NAME, { targets: [BEARS, SPIDER], pay: true });
      g.passAll();
      g.expect.counters(BEARS, { '+1/+1': 4 });
      g.expect.counters(SPIDER, { '+1/+1': 6 });
      g.expect.counters('Isamaru, Hound of Konda', { '+1/+1': 1 });
    },
  );

  test('Strive: a third target costs {1}{G} more, so it is not offered to a player who has five lands', () => {
    const g = scenario({ seats: 3 })
      .define(SOLIDARITY.card.definition)
      .seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .battlefield(BEARS, SPIDER, 'Isamaru, Hound of Konda')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(() =>
      g.act(0).cast(NAME, { targets: [BEARS, SPIDER, 'Isamaru, Hound of Konda'], pay: true }),
    ).toThrow(/room for 2/);
  });

  test('three targets across all opponents, each doubled once', () => {
    const g = table(4);
    g.act(0).cast(NAME, {
      targets: [BEARS, SPIDER, 'Isamaru, Hound of Konda'],
      pay: true,
    });
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 4 });
    g.expect.counters(SPIDER, { '+1/+1': 6 });
    g.expect.counters('Isamaru, Hound of Konda', { '+1/+1': 2 });
  });

  test('any number includes none: the spell is cast with no target and nothing changes', () => {
    const g = table(3);
    g.act(0).cast(NAME, { targets: [], pay: true });
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 2 });
    g.expect.counters(SPIDER, { '+1/+1': 3 });
  });

  test('a creature with no +1/+1 counters stays without any', () => {
    const g = scenario({ seats: 3 })
      .define(SOLIDARITY.card.definition)
      .seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield('Forest', 'Forest')
      .battlefield(BEARS)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NAME, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.counters(BEARS, {});
  });
});

describe('Cauldron of Souls (CR 115.1, 601.2c, 611.2a, 613.1f, 514.2)', () => {
  const NAME = CAULDRON.golden.name;
  const table = (seats: 3 | 4) => {
    const b = scenario({ seats })
      .define(CAULDRON.card.definition)
      .seat(0)
      .library(...FILLER)
      .battlefield(NAME, BEARS)
      .seat(1)
      .library(...FILLER)
      .battlefield(SPIDER)
      .seat(2)
      .library(...FILLER)
      .battlefield('Isamaru, Hound of Konda');
    const withFour = seats === 4 ? b.seat(3).library(...FILLER) : b;
    return withFour.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test.each([3, 4] as const)(
    '%i seats: creatures of different players gain persist until end of turn only',
    (seats) => {
      const g = table(seats);
      g.expect.derived(BEARS, { keywords: [] });
      g.act(0).activate(NAME, { targets: [BEARS, SPIDER] });
      g.passAll();
      g.expect.derived(BEARS, { keywords: ['persist'] });
      g.expect.derived(SPIDER, { keywords: ['reach', 'persist'] });
      g.expect.derived('Isamaru, Hound of Konda', { keywords: [] });
      // CR 514.2: the effect ends in the cleanup step.
      g.advanceTo('precombatMain', { turn: 'next' });
      g.expect.derived(BEARS, { keywords: [] });
      g.expect.derived(SPIDER, { keywords: ['reach'] });
    },
  );

  test('any number includes none', () => {
    const g = table(4);
    g.act(0).activate(NAME, { targets: [] });
    g.passAll();
    g.expect.derived(BEARS, { keywords: [] });
  });
});
