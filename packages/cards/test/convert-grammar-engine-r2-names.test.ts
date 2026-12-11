// Guardian Project and Watchful Radstag (Mutant Menace deck, round 2). The REAL Oracle text from the golden corpus goes through the grammar as a card with no override, is
// defined in an engine scenario and is played through applyAction at tables of three and four seats. Pins: CR 702.100a and 702.100b (a creature evolves when evolve puts a
// counter on it, and only then), CR 603.2 (the trigger), CR 707.2 and 111.4 (a token copy does not copy counters), CR 201.2 (names) and CR 603.4 (the intervening "if").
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
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const LIBRARY = Array.from({ length: 12 }, () => 'Forest');
const BEARS = 'Grizzly Bears'; // 2/2, {1}{G}
const SPIDER = 'Giant Spider'; // 2/4, {3}{G}

describe('Watchful Radstag: "Whenever this creature evolves, create a token that\'s a copy of it."', () => {
  const radstag = real('Watchful Radstag');
  const RADSTAG = radstag.name;

  test('the AST: the evolve keyword and an evolves trigger that makes a token copy of the creature', () => {
    expect(radstag.faces[0]?.abilities[0]).toMatchObject({
      kind: 'keyword',
      keyword: { kind: 'evolve' },
    });
    expect(radstag.faces[0]?.abilities[1]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'evolves', what: { kind: 'this' } },
      effect: { kind: 'createToken', token: { kind: 'copyOf', object: { kind: 'this' } } },
    });
  });

  const start = (seats: 3 | 4, hand: string, opponentBoard: string[] = []) => {
    const b = scenario({ seats })
      .define(radstag)
      .seat(0)
      .library(...LIBRARY)
      .hand(hand)
      .battlefield('Forest', { count: 4 })
      .battlefield(RADSTAG);
    for (const [i, name] of opponentBoard.entries()) {
      b.seat(i + 1)
        .library(...LIBRARY)
        .battlefield(name);
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  const radstags = (g: ReturnType<typeof start>) => g.find({ name: RADSTAG, zone: 'battlefield' });

  test('a creature with greater toughness enters: it evolves (CR 702.100b) and the token copy comes, with no counter of its own (CR 707.2)', () => {
    const g = start(3, SPIDER);
    g.act(0).cast(SPIDER, { pay: true });
    g.passAll(); // the spell resolves; the evolve ability goes on the stack and resolves
    g.passAll();
    const all = radstags(g);
    expect(all).toHaveLength(2);
    const original = all.find((o) => !o.token);
    const token = all.find((o) => o.token);
    expect(original?.counters['+1/+1']).toBe(1);
    expect(token?.counters['+1/+1'] ?? 0).toBe(0);
    g.expect.invariants();
  });

  test('a creature that is not greater in either stat: evolve does not trigger and no token is made', () => {
    const g = start(4, BEARS, [SPIDER, SPIDER]);
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.passAll();
    expect(radstags(g)).toHaveLength(1);
    g.expect.counters(RADSTAG, {});
  });

  test("a creature an opponent controls entering does not evolve it (CR 702.100a: 'a creature you control')", () => {
    const g = scenario({ seats: 3 })
      .define(radstag)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(RADSTAG)
      .seat(1)
      .library(...LIBRARY)
      .hand(SPIDER)
      .battlefield('Forest', { count: 4 })
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast(SPIDER, { pay: true });
    g.passAll();
    g.passAll();
    expect(radstags(g)).toHaveLength(1);
    g.expect.counters(RADSTAG, {});
  });
});

describe('Guardian Project: "Whenever a nontoken creature you control enters, if it doesn\'t have the same name as another creature you control or a creature card in your graveyard, draw a card."', () => {
  const guardian = real('Guardian Project');
  const GUARDIAN = guardian.name;

  const base = (seats: 3 | 4) =>
    scenario({ seats })
      .define(guardian)
      .seat(0)
      .library(...LIBRARY)
      .hand(BEARS)
      .battlefield('Forest', { count: 2 })
      .battlefield(GUARDIAN);

  const cast = (b: ReturnType<typeof base>) => {
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.passAll();
    return g;
  };

  test('a name no other creature of yours has: draw a card', () => {
    const g = cast(
      base(3)
        .seat(1)
        .library(...LIBRARY),
    );
    g.expect.handSize(0, 1);
  });

  test('another creature you control with the same name: no card', () => {
    const g = cast(
      base(4)
        .battlefield(BEARS)
        .seat(1)
        .library(...LIBRARY),
    );
    g.expect.handSize(0, 0);
  });

  test('a creature card with the same name in your graveyard: no card', () => {
    const g = cast(
      base(3)
        .graveyard(BEARS)
        .seat(1)
        .library(...LIBRARY),
    );
    g.expect.handSize(0, 0);
  });

  test("the same name under an opponent's control or in an opponent's graveyard does not stop it", () => {
    const g = cast(
      base(4)
        .seat(1)
        .library(...LIBRARY)
        .battlefield(BEARS)
        .seat(2)
        .library(...LIBRARY)
        .graveyard(BEARS),
    );
    g.expect.handSize(0, 1);
  });
});
