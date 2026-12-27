// The cards of the Atraxa deck (issue 1316), converted from their real Oracle text in the golden corpus and played through applyAction: CR 107.4f (hybrid Phyrexian mana),
// CR 702.150a (compleated), CR 701.34a (proliferate), CR 603.2, CR 205.1a and 611.2a (a change of types with no duration), CR 606.3 (loyalty abilities), CR 500.7 (extra turns).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const corpus = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = corpus.find((c) => c.name === name);
  if (card === undefined) throw new Error(`no card ${name} in the corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed).toEqual([]);
  expect(imported.support.status).toBe('supported');
  expect(validateCard(imported.definition)).toEqual([]);
  return imported.definition;
}

const AJANI = 'Ajani, Sleeper Agent';
const EZURI = 'Ezuri, Stalker of Spheres';
const OKO = 'Oko, Thief of Crowns';
const TEFERI = 'Teferi, Master of Time';
const HYBRID = 'Voidwing Hybrid';
const BEARS = 'Grizzly Bears';

const table = (seats = 3) =>
  [AJANI, EZURI, OKO, TEFERI, HYBRID].reduce(
    (b, name) => b.define(real(name)),
    scenario({ seats }),
  );
const library = (name = 'Island') => Array.from({ length: 8 }, () => name);

describe('Ajani, Sleeper Agent', () => {
  test('cast with three lands: {G/W/P} is paid with 2 life and it enters with two fewer loyalty', () => {
    const g = table()
      .seat(0)
      .hand(AJANI)
      .battlefield('Forest', 'Forest', 'Plains')
      .library(...library())
      .build();
    g.act(0).cast(AJANI, { pay: true });
    g.passAll();
    g.expect.life(0, 38);
    g.expect.counters(AJANI, { loyalty: 2 });
  });

  test('with four lands the symbol is paid with mana', () => {
    const g = table()
      .seat(0)
      .hand(AJANI)
      .battlefield('Forest', 'Forest', 'Plains', 'Plains')
      .library(...library())
      .build();
    g.act(0).cast(AJANI, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.counters(AJANI, { loyalty: 4 });
  });

  test('+1 takes a creature card; another card may go to the bottom', () => {
    const g = table().seat(0).battlefield(AJANI).library(BEARS, 'Island', 'Forest').build();
    g.act(0).activate(AJANI, { ability: 1 });
    g.passAll();
    g.expect.zone(BEARS, 'hand');
  });

  test('−3 divides three counters among chosen creatures, which gain vigilance', () => {
    const g = table()
      .seat(0)
      .battlefield(AJANI)
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'b' })
      .battlefield(BEARS, { label: 'c' })
      .library(...library())
      .build();
    g.act(0).activate(AJANI, { ability: 2, targets: ['a', 'b'], divide: [2, 1] });
    g.passAll();
    g.expect.counters('a', { '+1/+1': 2 });
    g.expect.counters('b', { '+1/+1': 1 });
    g.expect.derived('a', { keywords: ['vigilance'] });
    g.expect.derived('c', { keywords: [] });
  });
});

describe('proliferate triggers', () => {
  test('Ezuri proliferates twice as it enters and draws two, with nothing to choose', () => {
    const g = table()
      .seat(0)
      .hand(EZURI)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Island', 'Island', 'Island')
      .library(...library())
      .build();
    g.act(0).cast(EZURI, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.choose(0, { kind: 'payAuto' });
    g.passAll();
    g.passAll();
    g.passAll();
    expect(g.find({ name: 'Island', zone: 'hand', seat: 0 })).toHaveLength(2);
  });

  test('Voidwing Hybrid returns from the graveyard when its owner proliferates', () => {
    const g = table()
      .seat(0)
      .hand(EZURI)
      .graveyard(HYBRID)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Island', 'Island', 'Island')
      .library(...library())
      .build();
    g.act(0).cast(EZURI, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.choose(0, { kind: 'payAuto' });
    for (let i = 0; i < 12 && g.find({ name: HYBRID, zone: 'hand' }).length === 0; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'orderTriggers') g.act(0).orderTriggers(...d.triggers.map((_, k) => k));
      else g.passAll();
    }
    g.expect.zone(HYBRID, 'hand');
  });
});

describe('Oko, Thief of Crowns', () => {
  test('+1 makes a creature a green Elk 3/3 with no abilities, for good', () => {
    const g = table()
      .seat(0)
      .battlefield(OKO)
      .library(...library())
      .seat(1)
      .battlefield('Serra Angel')
      .library(...library())
      .build();
    g.act(0).activate(OKO, { ability: 1, targets: ['Serra Angel'] });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt('Serra Angel', 3, 3);
    g.expect.derived('Serra Angel', {
      types: ['creature'],
      subtypes: ['Elk'],
      colors: ['G'],
      keywords: [],
    });
  });

  test('+1 on an artifact: it is a creature and no longer an artifact', () => {
    const g = table()
      .seat(0)
      .battlefield(OKO, 'Sol Ring')
      .library(...library())
      .build();
    g.act(0).activate(OKO, { ability: 1, targets: ['Sol Ring'] });
    g.passAll();
    g.expect.derived('Sol Ring', { types: ['creature'], subtypes: ['Elk'] });
    g.expect.pt('Sol Ring', 3, 3);
  });
});

describe('Teferi, Master of Time', () => {
  test("its abilities are activated on an opponent's turn, once on each turn", () => {
    const g = table()
      .seat(0)
      .battlefield(TEFERI)
      .library(...library())
      .seat(1)
      .library(...library())
      .seat(2)
      .library(...library())
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).activate(TEFERI, { ability: 1 });
    g.expect.counters(TEFERI, { loyalty: 4 });
    g.passAll();
    // The one card drawn is the one discarded.
    expect(g.find({ name: 'Island', zone: 'graveyard' })).toHaveLength(1);
    g.act(1).pass();
    g.act(2).pass();
    expect(g.act(0).try.activate(TEFERI, { ability: 1 }).ok).toBe(false);
  });

  test('−10 takes two extra turns', () => {
    const g = table()
      .seat(0)
      .battlefield(TEFERI, { counters: { loyalty: 10 } })
      .library(...library())
      .seat(1)
      .library(...library())
      .seat(2)
      .library(...library())
      .build();
    g.act(0).activate(TEFERI, { ability: 3 });
    g.passAll();
    expect(g.state.extraTurns).toEqual([0, 0]);
  });
});
