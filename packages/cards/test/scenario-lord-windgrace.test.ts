// Lord Windgrace (Nature's Vengeance, issue 208): a REAL card of the golden corpus read through the grammar only (no override) and played with the scenario DSL on three seats.
// Pins: CR 608.2c and 701.9 (+2: "If a land card is discarded this way, draw an additional card" reads what the discard before it did; an empty hand discards nothing, so only one card is
// drawn), CR 606 (loyalty abilities), CR 115.1 and 601.2c-style "up to" targets (-3: up to two target land cards from your graveyard to the battlefield, CR 400.7), CR 701.8 and 111.4 (-11:
// destroy up to six target nonland permanents, then create six tokens whether or not any was destroyed). The Scryfall rulings of the card were not re-read for this file.
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const WINDGRACE = real('Lord Windgrace');
const NAME = WINDGRACE.name;
const LIBRARY = Array.from({ length: 12 }, () => 'Island');
const PLUS_TWO = 0;
const MINUS_THREE = 1;
const MINUS_ELEVEN = 2;

const build = (
  configure: (b: ReturnType<ReturnType<typeof scenario>['seat']>) => void,
  loyalty = 5,
  other?: (b: ReturnType<ReturnType<typeof scenario>['seat']>) => void,
) => {
  const b = scenario({ seats: 3 })
    .define(WINDGRACE)
    .seat(0)
    .library(...LIBRARY);
  configure(b);
  b.battlefield(NAME, { counters: { loyalty } });
  const one = b.seat(1).library(...LIBRARY);
  other?.(one);
  return one
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
};

const tokens = (g: ScenarioGame) =>
  g.state.battlefield.flatMap((id) => {
    const obj = g.state.objects[id];
    return obj !== undefined && obj.token !== null ? [obj] : [];
  });

describe('the card is valid', () => {
  test('the real text parses to a valid definition', () => {
    expect(validateCard(WINDGRACE)).toEqual([]);
  });
});

describe('+2: Discard a card, then draw a card. If a land card is discarded this way, draw an additional card. (CR 608.2c, 701.9)', () => {
  test('a land discarded: two cards drawn', () => {
    const g = build((b) => b.hand('Forest', 'Grizzly Bears'));
    g.act(0).activate(NAME, { ability: PLUS_TWO });
    g.passAll();
    g.act(0).chooseCards('Forest');
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
    g.expect.handSize(0, 3);
    g.expect.librarySize(0, 10);
    g.expect.counters(NAME, { loyalty: 7 });
    g.expect.invariants();
  });

  test('a nonland card discarded: one card drawn', () => {
    const g = build((b) => b.hand('Forest', 'Grizzly Bears'));
    g.act(0).activate(NAME, { ability: PLUS_TWO });
    g.passAll();
    g.act(0).chooseCards('Grizzly Bears');
    g.expect.handSize(0, 2);
    g.expect.librarySize(0, 11);
  });

  test('an empty hand: nothing is discarded, one card is drawn', () => {
    const g = build(() => undefined);
    g.act(0).activate(NAME, { ability: PLUS_TWO });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.librarySize(0, 11);
  });
});

describe('-3: Return up to two target land cards from your graveyard to the battlefield.', () => {
  test('two lands come back, under your control', () => {
    const g = build((b) => b.graveyard('Forest', 'Plains', 'Mountain'));
    g.act(0).activate(NAME, { ability: MINUS_THREE, targets: ['Forest', 'Plains'] });
    g.passAll();
    g.expect.zone('Forest', 'battlefield', { seat: 0 });
    g.expect.zone('Plains', 'battlefield', { seat: 0 });
    g.expect.zone('Mountain', 'graveyard', { seat: 0 });
    g.expect.counters(NAME, { loyalty: 2 });
  });

  test('up to: with no target the ability still resolves', () => {
    const g = build((b) => b.graveyard('Forest'));
    g.act(0).activate(NAME, { ability: MINUS_THREE, targets: [] });
    g.passAll();
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
  });
});

describe('-11: Destroy up to six target nonland permanents, then create six 2/2 green Cat Warrior creature tokens with forestwalk.', () => {
  test('the targets of two opponents are destroyed and six Cat Warriors enter', () => {
    const g = build(
      () => undefined,
      11,
      (b) => b.battlefield('Giant Spider', 'Forest'),
    );
    g.act(0).activate(NAME, { ability: MINUS_ELEVEN, targets: ['Giant Spider'] });
    g.passAll();
    g.expect.zone('Giant Spider', 'graveyard', { seat: 1 });
    g.expect.zone('Forest', 'battlefield', { seat: 1 });
    const cats = tokens(g);
    expect(cats).toHaveLength(6);
    for (const cat of cats) {
      expect(cat.token?.characteristics).toMatchObject({
        name: 'Cat Warrior',
        power: 2,
        toughness: 2,
        colors: ['G'],
        subtypes: ['Cat', 'Warrior'],
      });
      expect(cat.token?.abilities).toMatchObject([
        { kind: 'keyword', keyword: { kind: 'landwalk' } },
      ]);
    }
    // The planeswalker was at 11 and paid it all: it is put into the graveyard (CR 704.5i), the tokens stay.
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
  });

  test('with no target the six tokens are still made', () => {
    const g = build(() => undefined, 11);
    g.act(0).activate(NAME, { ability: MINUS_ELEVEN, targets: [] });
    g.passAll();
    expect(tokens(g)).toHaveLength(6);
  });

  test('every target becomes illegal: the ability does not resolve and no token is made', () => {
    const g = build(
      () => undefined,
      11,
      (b) => b.battlefield('Giant Spider', 'Swamp', 'Swamp', 'Swamp').hand('Murder'),
    );
    g.act(0).activate(NAME, { ability: MINUS_ELEVEN, targets: ['Giant Spider'] });
    g.pass();
    g.act(1).cast('Murder', { targets: ['Giant Spider'], pay: true });
    g.passAll();
    g.expect.zone('Giant Spider', 'graveyard', { seat: 1 });
    expect(tokens(g)).toHaveLength(0);
  });
});
