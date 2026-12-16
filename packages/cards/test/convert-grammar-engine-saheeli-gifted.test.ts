// Saheeli, the Gifted (the Exquisite Invention deck): the REAL Oracle text of the card (the corpus's golden.jsonl) goes through the grammar as a card with no override, reads as
// supported, and is played through the engine. Pins: CR 606 (loyalty abilities), CR 111.4 (the Servo token), CR 702.41a and 601.2f (the next spell has affinity for artifacts: {1} less for
// each artifact its caster controls, counted as the cost is determined, generic mana only, used up by the first spell), CR 707.2 and 111.4 (a token copy of each artifact: copiable values
// only, a token copies what it copies), CR 613.1f and 603.7 (haste for those tokens, the delayed exile of those tokens only), CR 101.4 (three seats: an opponent's artifact is not copied).
import { readFileSync } from 'node:fs';
import { getLegalActions } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const load = (name: string) => {
  const found = cards.find((c) => c.name === name);
  if (found === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, JSON.stringify(imported.support)).toBe('supported');
  return imported.definition;
};
const SAHEELI = load('Saheeli, the Gifted');
const NAME = SAHEELI.name;
const FILLER = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island'] as const;
const BEARS = 'Grizzly Bears'; // {1}{G}
const BOLT = 'Lightning Bolt'; // {R}
const RING = 'Sol Ring';
const SNACK = 'SYNTHETIC Snack'; // a plain artifact with no mana ability

const PLUS_SERVO = 0;
const PLUS_AFFINITY = 1;
const MINUS_SEVEN = 2;

type Builder = ReturnType<typeof scenario>;

function game(configure: (b: Builder) => Builder, seats: 2 | 3 = 2, loyalty = 4) {
  const b = scenario({ seats })
    .define(SAHEELI)
    .seat(0)
    .library(...FILLER)
    .battlefield(NAME, { counters: { loyalty } });
  return configure(b)
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

const castable = (g: ReturnType<typeof game>, name: string): boolean => {
  const card = g.find({ name, zone: 'hand', seat: 0 })[0];
  return getLegalActions(g.state, 0).some(
    (a) => a.kind === 'castSpell' && a.object === card?.id && a.alternative === undefined,
  );
};

describe('+1: create a 1/1 colorless Servo artifact creature token (CR 606.4, 111.4)', () => {
  test('a Servo enters, loyalty goes up by one', () => {
    const g = game((b) => b);
    g.act(0).activate(NAME, { ability: PLUS_SERVO });
    g.expect.counters(NAME, { loyalty: 5 });
    g.passAll();
    const servo = g.find({ name: 'Servo', zone: 'battlefield', seat: 0 });
    expect(servo).toHaveLength(1);
    g.expect.pt(servo[0]?.id as string, 1, 1);
    g.expect.invariants();
  });
});

describe('+1: the next spell you cast this turn has affinity for artifacts (CR 702.41a, 601.2f)', () => {
  const setup = () => game((b) => b.battlefield(SNACK, SNACK).hand(BEARS, BEARS).pool('G'));

  test('without the ability a {1}{G} spell is not castable with {G}', () => {
    const g = setup();
    expect(castable(g, BEARS)).toBe(false);
  });

  test('two artifacts take {2} off generic mana: the Bears cost {G}', () => {
    const g = setup();
    g.act(0).activate(NAME, { ability: PLUS_AFFINITY });
    g.passAll();
    expect(castable(g, BEARS)).toBe(true);
    g.act(0).cast({ name: BEARS, nth: 0 }, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('it is used up by the first spell: the second pays full price', () => {
    const g = game((b) => b.battlefield(SNACK, SNACK).hand(BEARS, BEARS).pool('GGG'));
    g.act(0).activate(NAME, { ability: PLUS_AFFINITY });
    g.passAll();
    g.act(0).cast({ name: BEARS, nth: 0 }, { pay: true });
    g.passAll();
    // {G} was paid for the first: two remain, and the second Bears costs {1}{G} in full.
    expect(castable(g, BEARS)).toBe(true);
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 0 })).toHaveLength(2);
  });

  test('it reduces generic mana only: a {R} spell is not made cheaper', () => {
    const g = game((b) => b.battlefield(SNACK, SNACK).hand(BOLT).pool('G'));
    g.act(0).activate(NAME, { ability: PLUS_AFFINITY });
    g.passAll();
    expect(castable(g, BOLT)).toBe(false);
  });

  test('it counts only the artifacts you control, not an opponent s (CR 702.41a, three seats)', () => {
    const g = game(
      (b) => b.battlefield(SNACK).seat(1).battlefield(SNACK, SNACK).seat(0).hand(BEARS).pool('G'),
      3,
    );
    g.act(0).activate(NAME, { ability: PLUS_AFFINITY });
    g.passAll();
    // One artifact of its own: {1}{G} less {1} is {G}.
    expect(castable(g, BEARS)).toBe(true);
    const none = game((b) => b.seat(1).battlefield(SNACK, SNACK).seat(0).hand(BEARS).pool('G'), 3);
    none.act(0).activate(NAME, { ability: PLUS_AFFINITY });
    none.passAll();
    expect(castable(none, BEARS)).toBe(false);
  });

  test('it ends with the turn when no spell is cast', () => {
    const g = game((b) => b.battlefield(SNACK, SNACK).hand(BEARS).pool('G'));
    g.act(0).activate(NAME, { ability: PLUS_AFFINITY });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(castable(g, BEARS)).toBe(false);
  });
});

describe('-7: for each artifact you control, create a token that is a copy of it (CR 707.2, 111.4)', () => {
  test('one token copy per artifact, with haste, controlled by the caster; the artifacts of others are not copied', () => {
    const g = scenario({ seats: 3 })
      .define(SAHEELI)
      .seat(0)
      .library(...FILLER)
      .battlefield(NAME, { counters: { loyalty: 7 } })
      .battlefield(RING, { count: 2 })
      .seat(1)
      .library(...FILLER)
      .battlefield(RING)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(NAME, { ability: MINUS_SEVEN });
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    g.passAll();
    const mine = g.find({ name: RING, zone: 'battlefield', seat: 0 });
    expect(mine).toHaveLength(4);
    const tokens = mine.filter((o) => o.token !== null);
    expect(tokens).toHaveLength(2);
    for (const t of tokens) g.expect.derived(t.id, { keywords: ['haste'] });
    expect(g.find({ name: RING, zone: 'battlefield', seat: 1 })).toHaveLength(1);
    expect(
      g.find({ name: RING, zone: 'battlefield', seat: 1 }).filter((o) => o.token !== null),
    ).toHaveLength(0);
    g.expect.invariants();
  });

  test('the tokens are exiled at the beginning of the next end step, and the originals are not', () => {
    const g = scenario({ seats: 2 })
      .define(SAHEELI)
      .seat(0)
      .library(...FILLER)
      .battlefield(NAME, { counters: { loyalty: 7 } })
      .battlefield(RING, { count: 2 })
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(NAME, { ability: MINUS_SEVEN });
    g.passAll();
    expect(g.find({ name: RING, zone: 'battlefield', seat: 0 })).toHaveLength(4);
    g.advanceTo('end');
    g.passAll();
    const left = g.find({ name: RING, zone: 'battlefield', seat: 0 });
    expect(left).toHaveLength(2);
    expect(left.every((o) => o.token === null)).toBe(true);
    g.expect.invariants();
  });

  test('a token is copied too, with the copiable values it has (a Servo stays a 1/1 artifact creature)', () => {
    const g = game((b) => b.battlefield(RING), 2, 7);
    g.act(0).activate(NAME, { ability: PLUS_SERVO });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(0).activate(NAME, { ability: MINUS_SEVEN });
    g.passAll();
    const servos = g.find({ name: 'Servo', zone: 'battlefield', seat: 0 });
    expect(servos).toHaveLength(2);
    expect(servos.every((o) => o.token !== null)).toBe(true);
    for (const t of servos) {
      g.expect.pt(t.id, 1, 1);
      g.expect.derived(t.id, { types: ['artifact', 'creature'] });
    }
    g.expect.invariants();
  });

  test('the ultimate with no artifacts makes nothing', () => {
    const g = game((b) => b, 2, 7);
    g.act(0).activate(NAME, { ability: MINUS_SEVEN });
    g.passAll();
    expect(g.state.objects).toBeDefined();
    expect(Object.values(g.state.objects).filter((o) => o.token !== null)).toHaveLength(0);
  });
});
