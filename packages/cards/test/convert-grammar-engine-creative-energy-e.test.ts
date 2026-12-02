// The Creative Energy deck (issue 114), group E: the REAL Oracle text of each card (the corpus's golden.jsonl, taken from the issue) goes through the grammar as a card with no
// override, is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs. Tables of 3 seats.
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
  return imported.definition;
}

const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 8 }, () => 'Island');

describe('Cayth, Famed Mechanist: "Other nontoken creatures you control have fabricate 1." (CR 702.123a, 613.1f)', () => {
  const cayth = real('Cayth, Famed Mechanist');
  const board = () =>
    scenario({ seats: 3 })
      .define(cayth)
      .seat(0)
      .library(...LIBRARY)
      .hand(BEARS)
      .battlefield(cayth.name, 'Forest', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('the card is valid and the grant is a static fabricate 1 of the other nontoken creatures you control', () => {
    expect(validateCard(cayth)).toEqual([]);
    const face = cayth.faces[0];
    expect(face?.abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: {
          kind: 'filter',
          filter: { types: ['creature'], token: false, controller: 'you' },
          other: true,
        },
        keyword: { kind: 'fabricate', count: 1 },
      },
    });
  });

  test("a creature you cast triggers fabricate; an opponent's creature has no fabricate", () => {
    const g = board();
    const theirs = g.view(1).battlefield.find((o) => o.name === BEARS);
    expect(theirs?.keywords ?? []).not.toContain('fabricate');
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).decline();
    g.passAll();
    g.expect.zone('Servo', 'battlefield', { count: 1 });
  });

  test('Cayth entering triggers only its printed fabricate 1 ("other")', () => {
    const g = scenario({ seats: 3 })
      .define(cayth)
      .seat(0)
      .library(...LIBRARY)
      .hand(cayth.name)
      .battlefield('Island', 'Mountain', 'Plains', 'Plains')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(cayth.name, { pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.counters(cayth.name, { '+1/+1': 1 });
  });
});
