// "~'s power and toughness are each equal to the number of other creature cards in your graveyard." (Boneyard Mycodrax; `characteristicPt` over a `countOf` of graveyard cards with
// `other`). The AST is what the parser makes of the real text (packages/cards/test/parser-boneyard-g6.test.ts); the card here is SYNTHETIC, defined in this file.
// Pins: CR 604.3 and 604.3a (a characteristic-defining ability works in all zones), CR 208.2a (a printed "*" is defined by it), CR 109.1 and 400.3 ("other" leaves out the card itself,
// whichever zone it is in), CR 108.4a ("your graveyard" is the owner's, so no other seat's graveyard counts, at any number of seats), CR 611.3a (the number follows the
// graveyard), CR 704.5f (toughness 0 dies).
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const MYCODRAX = 'SYNTHETIC Test Mycodrax';
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const SPIDER = 'Giant Spider';
const BOLT = 'Lightning Bolt';

const OTHER_CREATURE_CARDS = {
  kind: 'countOf',
  filter: { zone: 'graveyard', controller: 'you', types: ['creature'], other: true },
} as const;

const mycodrax = singleFaceCard({
  name: MYCODRAX,
  manaCost: ['2', 'B'],
  types: ['creature'],
  subtypes: ['Fungus'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: '*',
  toughness: '*',
  oracleText:
    "SYNTHETIC Test Mycodrax's power and toughness are each equal to the number of other creature cards in your graveyard.",
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'characteristicPt',
        power: OTHER_CREATURE_CARDS,
        toughness: OTHER_CREATURE_CARDS,
      },
    },
  ],
});

describe('the card is valid', () => {
  test('validateCard finds nothing wrong', () => {
    expect(validateCard(mycodrax)).toEqual([]);
  });
});

describe('"the number of other creature cards in your graveyard" (CR 604.3, 109.1)', () => {
  test('on the battlefield: the creature cards of your graveyard, not the lands', () => {
    const g = scenario({ seats: 3 })
      .define(mycodrax)
      .seat(0)
      .battlefield(MYCODRAX)
      .graveyard(BEARS, ELVES, SPIDER, 'Forest')
      .build();
    g.expect.pt(MYCODRAX, 3, 3);
  });

  test('in the graveyard: it leaves itself out, so it is one less than the creature cards there', () => {
    const g = scenario({ seats: 3 })
      .define(mycodrax)
      .seat(0)
      .graveyard(MYCODRAX, BEARS, ELVES, 'Forest')
      .build();
    g.expect.pt({ name: MYCODRAX, zone: 'graveyard' }, 2, 2);
  });

  test('a second copy in the graveyard is another creature card and counts', () => {
    const g = scenario({ seats: 3 })
      .define(mycodrax)
      .seat(0)
      .battlefield(MYCODRAX)
      .graveyard(MYCODRAX, BEARS)
      .build();
    g.expect.pt({ name: MYCODRAX, zone: 'battlefield' }, 2, 2);
  });

  test('only your own graveyard counts: the graveyards of two opponents do not', () => {
    const g = scenario({ seats: 3 })
      .define(mycodrax)
      .seat(0)
      .battlefield(MYCODRAX)
      .graveyard(BEARS)
      .seat(1)
      .graveyard(ELVES, SPIDER, BEARS)
      .seat(2)
      .graveyard(ELVES, SPIDER)
      .build();
    g.expect.pt(MYCODRAX, 1, 1);
  });

  test('in a graveyard of seat 2 the owner is "you": that seat’s creature cards count, seat 0’s do not', () => {
    const g = scenario({ seats: 3 })
      .define(mycodrax)
      .seat(0)
      .graveyard(BEARS, ELVES, SPIDER)
      .seat(2)
      .graveyard(MYCODRAX, BEARS)
      .build();
    g.expect.pt({ name: MYCODRAX, zone: 'graveyard', seat: 2 }, 1, 1);
  });

  test('the number follows the graveyard: a creature that dies makes it bigger, and with none it is 0/0 and dies', () => {
    // Nothing in the graveyard: cast it and it dies to state-based actions (CR 704.5f).
    const empty = scenario({ seats: 3 })
      .define(mycodrax)
      .seat(0)
      .hand(MYCODRAX)
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .build();
    empty.act(0).cast(MYCODRAX, { pay: true });
    empty.passAll();
    empty.expect.zone(MYCODRAX, 'graveyard', { seat: 0 });

    const g = scenario({ seats: 3 })
      .define(mycodrax)
      .seat(0)
      .hand(BOLT)
      .battlefield(MYCODRAX, BEARS, 'Mountain')
      .graveyard(ELVES)
      .build();
    g.expect.pt(MYCODRAX, 1, 1);
    g.act(0).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.pt(MYCODRAX, 2, 2);
  });
});
