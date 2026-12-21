// Irenicus's Vile Duplication (top-1000 commander cards, group G1), the REAL card of the golden corpus imported through the grammar only and played through applyAction.
// "Create a token that's a copy of target creature you control, except the token has flying and it isn't legendary." The copy has the copiable values of the original, with the
// exceptions the text states: the keyword is part of its copiable values and the legendary supertype is gone, so the legend rule does not apply to the pair.
// Pins: CR 707.2 (copiable values), CR 707.9b (an exception to the characteristics of a copy), CR 205.4a (Supertypes: legendary), CR 704.5j (the legend rule: the legend rule applies to
// permanents with the same name that are legendary), CR 111.4 (a token copy has the name and characteristics of what it copies), CR 115.1 (the target is chosen as the spell is cast).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const DUPLICATION = real("Irenicus's Vile Duplication");
const HERO = parsed('SYNTHETIC Parsed Legend', 'Legendary Creature — Human Knight', 'Vigilance', {
  manaCost: '{2}{W}',
  power: '3',
  toughness: '3',
  colors: ['W'],
});
const TWO_FLYERS = parsed('SYNTHETIC Parsed Hawk', 'Creature — Bird', 'Flying', {
  manaCost: '{1}{W}',
  power: '2',
  toughness: '2',
  colors: ['W'],
});

const build = (seats = 3) => {
  const b = scenario({ seats })
    .define(DUPLICATION)
    .define(HERO)
    .define(TWO_FLYERS)
    .seat(0)
    .hand(DUPLICATION.name)
    .battlefield(HERO.name, TWO_FLYERS.name, 'Island', 'Island', 'Island', 'Island')
    .library('Island', { count: 8 });
  for (let s = 1; s < seats; s += 1) {
    b.seat(s as 1 | 2 | 3)
      .battlefield('Grizzly Bears')
      .library('Island', { count: 8 });
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe("Irenicus's Vile Duplication", () => {
  test('the grammar reads a token copy of the target creature you control, with flying and no legendary supertype', () => {
    const spell = DUPLICATION.faces[0]?.spell;
    expect(spell?.targets).toEqual([
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
        },
      },
    ]);
    expect(spell?.effect).toMatchObject({
      kind: 'createToken',
      token: {
        kind: 'copyOf',
        object: { kind: 'target', id: 't1' },
        notLegendary: true,
        abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }],
      },
      count: 1,
    });
  });

  test('the token has flying, is not legendary, and keeps the other abilities of the original; the original stays legendary (three seats)', () => {
    const g = build(3);
    g.act(0).cast(DUPLICATION.name, { targets: [HERO.name], pay: true });
    g.passAll();
    expect(g.find({ name: HERO.name, zone: 'battlefield', seat: 0 })).toHaveLength(2);
    g.expect.derived(
      { name: HERO.name, zone: 'battlefield', seat: 0, nth: 0 },
      { supertypes: ['legendary'], keywords: ['vigilance'] },
    );
    g.expect.derived(
      { name: HERO.name, zone: 'battlefield', seat: 0, nth: 1 },
      { supertypes: [], keywords: ['vigilance', 'flying'] },
    );
    g.expect.invariants();
  });

  test('the legend rule does not remove either permanent', () => {
    const g = build(3);
    g.act(0).cast(DUPLICATION.name, { targets: [HERO.name], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.passAll();
    expect(g.find({ name: HERO.name, zone: 'battlefield', seat: 0 })).toHaveLength(2);
    g.expect.noEvent({ kind: 'legendRule' });
  });

  test('a creature that already has flying: the second instance is redundant (CR 702.9c)', () => {
    const g = build(3);
    g.act(0).cast(DUPLICATION.name, { targets: [TWO_FLYERS.name], pay: true });
    g.passAll();
    expect(g.find({ name: TWO_FLYERS.name, zone: 'battlefield', seat: 0 })).toHaveLength(2);
    g.expect.derived(
      { name: TWO_FLYERS.name, zone: 'battlefield', seat: 0, nth: 1 },
      { keywords: ['flying', 'flying'] },
    );
  });

  test('only a creature you control can be the target (three seats)', () => {
    const g = build(3);
    g.act(0).cast(DUPLICATION.name);
    const pending = g.state.pending;
    if (pending?.kind !== 'targets') throw new Error(`expected targets, got ${pending?.kind}`);
    const legal = pending.specs[0]?.legal ?? [];
    const mine = g.find({ name: HERO.name, zone: 'battlefield', seat: 0 }).map((o) => o.id);
    const theirs = [
      ...g.find({ name: 'Grizzly Bears', zone: 'battlefield', seat: 1 }).map((o) => o.id),
      ...g.find({ name: 'Grizzly Bears', zone: 'battlefield', seat: 2 }).map((o) => o.id),
    ];
    expect(legal.some((t) => t.kind === 'object' && mine.includes(t.id))).toBe(true);
    expect(legal.some((t) => t.kind === 'object' && theirs.includes(t.id))).toBe(false);
  });
});
