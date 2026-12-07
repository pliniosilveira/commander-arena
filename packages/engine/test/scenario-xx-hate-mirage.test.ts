// "Choose up to two target creatures you don't control. For each of those creatures, create a token that's a copy of that creature. Those tokens gain haste. Exile them at the beginning
// of the next end step." (Hate Mirage, issue 156), with a SYNTHETIC card of the same ability (src/cards/fixtures/synthetic-hate-mirage.ts). Pins: CR 115.1 and 601.2c ("up to two" may
// be none, one or two targets), CR 707.2 and 111.4 (the token copies the copiable values: no counters, damage or other effects), CR 111.2 (the token is controlled by the controller
// of the spell, not by the player who controlled the creature), CR 608.2b (a target that became illegal is not copied; the spell does nothing when all are), CR 611.2a and 613.1f (the
// haste is given to the token after it is created, so it is not copied), CR 603.7 and 603.7c (the delayed ability exiles the tokens this spell made, and no others), CR 101.4 (three
// seats: the creatures of two different opponents).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SPELL = 'SYNTHETIC Mirage Spell'; // sorcery {3}{R}
const BEARS = 'Grizzly Bears'; // 2/2
const ANGEL = 'Serra Angel'; // 4/4 flying vigilance
const UNSUMMON = 'Unsummon';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

type Builder = ReturnType<typeof scenario>;
type Game = ReturnType<Builder['build']>;

const tokens = (g: Game, name: string, seat: number) =>
  g.find({ name, zone: 'battlefield', seat }).filter((o) => o.token !== null);
/** Every token seat 0 controls. */
const myTokens = (g: Game) => [BEARS, ANGEL].flatMap((name) => tokens(g, name, 0));
const originals = (g: Game, name: string, seat: number) =>
  g.find({ name, zone: 'battlefield', seat }).filter((o) => o.token === null);

/** Three seats; seat 0 holds the spell and four Mountains, seat 1 a Bears with two +1/+1 counters, seat 2 an Angel; seat 0 has its own Bears. */
function build(extra: (b: Builder) => void = () => {}) {
  const b = scenario({ seats: 3 })
    .seat(0)
    .library(...LIBRARY)
    .hand(SPELL)
    .battlefield('Mountain', { count: 4 })
    .battlefield(BEARS, { label: 'mine' })
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS, { label: 'a', counters: { '+1/+1': 2 } })
    .seat(2)
    .library(...LIBRARY)
    .battlefield(ANGEL, { label: 'b' });
  extra(b);
  return b.seat(0).at('precombatMain', { active: 0 }).build();
}

describe('the card is valid', () => {
  test('SYNTHETIC Mirage Spell', () => {
    expect(validateCard(syntheticCard(SPELL))).toEqual([]);
  });
});

describe('copies of the creatures of two different opponents (CR 707.2, 111.2, 101.4)', () => {
  test('one token of each, controlled by the caster, with haste; the originals are untouched', () => {
    const g = build();
    g.act(0).cast(SPELL, { pay: true, targets: ['a', 'b'] });
    g.passAll();
    const bears = tokens(g, BEARS, 0);
    const angels = tokens(g, ANGEL, 0);
    expect(bears).toHaveLength(1);
    expect(angels).toHaveLength(1);
    expect(tokens(g, BEARS, 1)).toHaveLength(0);
    expect(tokens(g, ANGEL, 2)).toHaveLength(0);
    expect(originals(g, BEARS, 1)).toHaveLength(1);
    expect(originals(g, ANGEL, 2)).toHaveLength(1);
    g.expect.derived(bears[0]?.id as string, { keywords: ['haste'] });
    g.expect.derived(angels[0]?.id as string, { keywords: ['flying', 'vigilance', 'haste'] });
    g.expect.invariants();
  });

  test('the counters of the creature are not copied (CR 707.2)', () => {
    const g = build();
    g.expect.pt('a', 4, 4);
    g.act(0).cast(SPELL, { pay: true, targets: ['a'] });
    g.passAll();
    const copy = tokens(g, BEARS, 0)[0]?.id as string;
    g.expect.pt(copy, 2, 2);
    g.expect.counters(copy, {});
    g.expect.pt('a', 4, 4);
  });

  test('a creature of the caster is not a legal target', () => {
    const g = build();
    expect(() => g.act(0).cast(SPELL, { pay: true, targets: ['mine'] })).toThrow();
  });

  test('more than two targets are not allowed', () => {
    const g = build((b) => b.seat(1).battlefield(BEARS, { label: 'c' }));
    expect(() => g.act(0).cast(SPELL, { pay: true, targets: ['a', 'b', 'c'] })).toThrow();
  });
});

describe('up to two: none, one or two (CR 601.2c)', () => {
  test('one target: one token', () => {
    const g = build();
    g.act(0).cast(SPELL, { pay: true, targets: ['b'] });
    g.passAll();
    expect(tokens(g, ANGEL, 0)).toHaveLength(1);
    expect(tokens(g, BEARS, 0)).toHaveLength(0);
  });

  test('no target: the spell is cast and does nothing', () => {
    const g = build();
    g.act(0).cast(SPELL, { pay: true, targets: [] });
    g.passAll();
    expect(myTokens(g)).toHaveLength(0);
    g.advanceTo('end');
    g.passAll();
    g.expect.invariants();
  });
});

describe('a target that became illegal (CR 608.2b)', () => {
  test('is not copied; the other one is: one token, not two', () => {
    const g = build((b) => b.seat(1).hand(UNSUMMON).battlefield('Island'));
    g.act(0).cast(SPELL, { pay: true, targets: ['a', 'b'] });
    g.act(0).pass();
    g.act(1).cast(UNSUMMON, { pay: true, targets: ['a'] });
    g.passAll();
    expect(tokens(g, BEARS, 0)).toHaveLength(0);
    expect(tokens(g, ANGEL, 0)).toHaveLength(1);
  });

  test('both illegal: no token is made', () => {
    const g = build((b) => {
      b.seat(1).hand(UNSUMMON).battlefield('Island');
      b.seat(2).hand(UNSUMMON).battlefield('Island');
    });
    g.act(0).cast(SPELL, { pay: true, targets: ['a', 'b'] });
    g.act(0).pass();
    g.act(1).cast(UNSUMMON, { pay: true, targets: ['a'] });
    g.act(1).pass();
    g.act(2).cast(UNSUMMON, { pay: true, targets: ['b'] });
    g.passAll();
    expect(myTokens(g)).toHaveLength(0);
  });
});

describe('the tokens are exiled at the beginning of the next end step (CR 603.7, 603.7c)', () => {
  test('only the tokens this spell made: the originals and the caster’s own creature stay', () => {
    const g = build();
    g.act(0).cast(SPELL, { pay: true, targets: ['a', 'b'] });
    g.passAll();
    expect(tokens(g, BEARS, 0)).toHaveLength(1);
    expect(tokens(g, ANGEL, 0)).toHaveLength(1);
    g.advanceTo('end');
    g.passAll();
    expect(tokens(g, BEARS, 0)).toHaveLength(0);
    expect(tokens(g, ANGEL, 0)).toHaveLength(0);
    expect(originals(g, BEARS, 1)).toHaveLength(1);
    expect(originals(g, ANGEL, 2)).toHaveLength(1);
    expect(originals(g, BEARS, 0)).toHaveLength(1);
    g.expect.invariants();
  });

  test('a token that left before the end step does nothing at it', () => {
    const g = build((b) => b.seat(0).hand(UNSUMMON).battlefield('Island'));
    g.act(0).cast(SPELL, { pay: true, targets: ['b'] });
    g.passAll();
    const token = tokens(g, ANGEL, 0)[0]?.id as string;
    g.act(0).cast(UNSUMMON, { pay: true, targets: [token] });
    g.passAll();
    expect(tokens(g, ANGEL, 0)).toHaveLength(0);
    g.advanceTo('end');
    g.passAll();
    g.expect.invariants();
  });
});
