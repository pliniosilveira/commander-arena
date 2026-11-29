// Leveler cards (CR 702.87, 711): Level up and the level symbols.
// Pins: CR 702.87a (Level up is an activated ability: put a level counter on this permanent, only as a sorcery), 711.2a and 711.2b ("LEVEL N1-N2" and "LEVEL N3+": with that many level
// counters the creature has base power and toughness [P/T] and has [abilities]), 711.4 (the level up ability is there at every level), 711.5 (fewer than N1 counters: the uppermost box),
// 711.6 (every zone but the battlefield: the uppermost box), 707.2 (counters are not copiable).
// All cards are SYNTHETIC (src/cards/fixtures/synthetic-leveler.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { scenario } from '../src/testing/index';

const LEVELER = 'SYNTHETIC Leveler'; // 1/1; level up {1}{G}; 2-4: flying 3/3; 5+: flying, {T}: Elephant, 4/4
const TWIN = 'SYNTHETIC Tapped Twin'; // a tapped token copy of target creature you control
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const game = (counters: Readonly<Record<string, number>> = {}) =>
  scenario()
    .seat(0)
    .library(...LIBRARY)
    .battlefield(LEVELER, { counters })
    .battlefield('Forest', { count: 6 })
    .seat(1)
    .library(...LIBRARY)
    .build();

/** The index of an activated ability among the derived ones (it moves when a band's abilities come in): the level up ability costs mana, the Elephant ability taps. */
const indexOf = (g: ReturnType<typeof game>, cost: 'mana' | 'tap'): number => {
  const i = derive(g.state, g.object(LEVELER)).abilities.findIndex(
    (a) => a.kind === 'activated' && a.cost[0]?.kind === cost,
  );
  if (i < 0) throw new Error(`no ${cost} ability`);
  return i;
};

const kindsOf = (g: ReturnType<typeof game>): string[] =>
  derive(g.state, g.object(LEVELER)).abilities.flatMap((a) =>
    a.kind === 'keyword' ? [a.keyword.kind] : a.kind === 'activated' ? ['activated'] : [],
  );

describe('the card is valid', () => {
  test('a leveler passes validateCard', () => {
    expect(validateCard(syntheticCard(LEVELER))).toEqual([]);
  });

  test('a level symbol needs the layout, a first number from 1, an order and one ability or more', () => {
    const card = syntheticCard(LEVELER);
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    const band = face.abilities.find((a) => a.kind === 'levelBand');
    if (band === undefined || band.kind !== 'levelBand') throw new Error('no band');
    const bad = (abilities: unknown, layout = 'leveler') =>
      JSON.stringify(validateCard({ ...card, layout, faces: [{ ...face, abilities }] } as never));
    const up = face.abilities[0];
    expect(bad([band])).toContain('level up ability');
    expect(bad([up, { ...band, min: 0 }])).toContain('first number');
    expect(bad([up, { ...band, min: 3, max: 2 }])).toContain('last number');
    expect(bad([up, { ...band, abilities: [] }])).toContain('at least one ability');
    expect(bad([up, band, band])).toContain('in order');
    expect(bad([up, { ...band, abilities: [band] }])).toContain('levelBand');
    expect(bad([up, band], 'normal')).toContain('only a leveler card');
  });
});

describe('CR 702.87a: Level up expands into an activated ability', () => {
  test('derive appends it: its cost, a level counter on this, sorcery speed', () => {
    const g = game();
    const abilities = derive(g.state, g.object(LEVELER)).abilities;
    expect(abilities.map((a) => a.kind)).toEqual(['keyword', 'activated']);
    expect(abilities[1]).toEqual({
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['1', 'G'] }],
      timing: 'sorcery',
      effect: { kind: 'addCounters', objects: { kind: 'this' }, counter: 'level', count: 1 },
    });
  });

  test('activating it puts a level counter on the permanent', () => {
    const g = game();
    g.act(0)
      .activate(LEVELER, { ability: indexOf(g, 'mana') })
      .pay();
    g.passAll();
    g.expect.counters(LEVELER, { level: 1 });
  });

  test('only as a sorcery: not in another phase, not on an opponent turn', () => {
    const g = game();
    g.expect.legal(0, { activate: LEVELER });
    const combat = scenario()
      .seat(0)
      .battlefield(LEVELER, 'Forest', 'Forest')
      .at('beginningOfCombat')
      .seat(1)
      .build();
    combat.expect.illegal(0, { activate: LEVELER });
    const theirs = scenario()
      .seat(0)
      .battlefield(LEVELER, 'Forest', 'Forest')
      .seat(1)
      .at('precombatMain', { active: 1, priority: 0 })
      .build();
    theirs.expect.illegal(0, { activate: LEVELER });
  });

  test('CR 711.4: it is there at every level, however many counters the permanent has', () => {
    for (const level of [0, 1, 4, 5, 30]) {
      const g = game({ level });
      expect(kindsOf(g)).toContain('levelUp');
      g.expect.legal(0, { activate: LEVELER });
    }
  });
});

describe('CR 711.2a, 711.2b, 711.5: the level symbols by number of level counters', () => {
  test.each([
    [0, 1, 1, []],
    [1, 1, 1, []],
    [2, 3, 3, ['flying']],
    [4, 3, 3, ['flying']],
    [5, 4, 4, ['flying', 'activated']],
    [9, 4, 4, ['flying', 'activated']],
  ])('%i level counters: base power and toughness %i/%i, abilities %j', (level, p, t, gated) => {
    const g = game({ level });
    g.expect.pt(LEVELER, p, t);
    const found = kindsOf(g);
    // The level up keyword and the activated ability it expands to are there at every level (CR 711.4).
    expect(found.filter((k) => k === 'activated')).toHaveLength(
      gated.includes('activated') ? 2 : 1,
    );
    expect(found.includes('flying')).toBe(gated.includes('flying'));
  });

  test('the base power and toughness is under the layers: +1/+1 counters count (layer 7c)', () => {
    game({ level: 2, '+1/+1': 2 }).expect.pt(LEVELER, 5, 5);
    game({ level: 3, '-1/-1': 1 }).expect.pt(LEVELER, 2, 2);
  });

  test('a level up that resolves moves the creature up a band as the counter arrives', () => {
    const g = game({ level: 1 });
    g.expect.pt(LEVELER, 1, 1);
    g.act(0)
      .activate(LEVELER, { ability: indexOf(g, 'mana') })
      .pay();
    g.passAll();
    g.expect.counters(LEVELER, { level: 2 });
    g.expect.pt(LEVELER, 3, 3);
    expect(kindsOf(g)).toContain('flying');
  });
});

describe('CR 711.6: outside the battlefield the card has the power and toughness of its uppermost box', () => {
  test('in the hand', () => {
    const g = scenario().seat(0).hand(LEVELER).seat(1).build();
    const view = derive(g.state, g.object(LEVELER));
    expect([view.power, view.toughness]).toEqual([1, 1]);
    expect(view.abilities.map((a) => a.kind)).toEqual(['keyword', 'activated']);
  });

  test('in the graveyard, whatever counters it had', () => {
    const g = scenario().seat(0).graveyard(LEVELER).seat(1).build();
    const view = derive(g.state, g.object(LEVELER));
    expect([view.power, view.toughness]).toEqual([1, 1]);
  });
});

describe('CR 707.2: counters are not copiable', () => {
  test('a token copy of a leveler with level counters has none, so the printed box and no band', () => {
    const g = scenario()
      .seat(0)
      .hand(TWIN)
      .battlefield(LEVELER, { counters: { level: 6 } })
      .battlefield('Island', { count: 2 })
      .seat(1)
      .build();
    g.act(0).cast(TWIN, { targets: [LEVELER], pay: true });
    g.passAll();
    const copy = g.find({ name: LEVELER, zone: 'battlefield' }).find((o) => o.token !== null);
    if (copy === undefined) throw new Error('no copy');
    expect(copy.counters.level ?? 0).toBe(0);
    const view = derive(g.state, copy);
    expect([view.power, view.toughness]).toEqual([1, 1]);
    expect(view.abilities.filter((a) => a.kind === 'activated')).toHaveLength(1);
    const original = g.find({ name: LEVELER, zone: 'battlefield' }).find((o) => o.token === null);
    if (original === undefined) throw new Error('no original');
    const own = derive(g.state, original);
    expect([own.power, own.toughness]).toEqual([4, 4]);
  });
});

describe('playing the card: the Elephants of the top band, with 2, 3 and 4 seats', () => {
  for (const seats of [2, 3, 4]) {
    test(`${seats} seats: level up to 5, then {T} makes an Elephant for the controller`, () => {
      const b = scenario({ seats })
        .seat(0)
        .library(...LIBRARY)
        .battlefield(LEVELER, { counters: { level: 4 } })
        .battlefield('Forest', { count: 4 });
      for (let s = 1; s < seats; s += 1) b.seat(s).library(...LIBRARY);
      const g = b.build();
      g.expect.pt(LEVELER, 3, 3);
      g.act(0)
        .activate(LEVELER, { ability: indexOf(g, 'mana') })
        .pay();
      g.passAll();
      g.expect.counters(LEVELER, { level: 5 });
      g.expect.pt(LEVELER, 4, 4);
      g.act(0).activate(LEVELER, { ability: indexOf(g, 'tap') });
      g.passAll();
      const elephants = g.find({ name: 'Elephant', zone: 'battlefield' });
      expect(elephants).toHaveLength(1);
      expect(elephants[0]?.controller).toBe(0);
      g.expect.pt('Elephant', 3, 3);
      g.expect.invariants();
    });
  }
});
