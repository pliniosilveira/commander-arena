// From Cute to Brute, group E1 (Valentin, Dean of the Vein // Lisette, Dean of the Root): the real card goes through the grammar with no override, is validated and is played through
// applyAction on a table of three seats. Pins CR 614.1a (the creature is exiled instead and never dies), CR 603.12 (a reflexive ability: "when you do", created as the creature is exiled)
// and CR 118.1 (the payment is optional and made as that ability resolves).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((candidate) => candidate.name.startsWith(name));
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const VALENTIN = real('Valentin, Dean of the Vein');
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('Valentin, Dean of the Vein // Lisette, Dean of the Root', () => {
  test('is supported and validates', () => {
    expect(validateCard(VALENTIN)).toEqual([]);
  });

  test('the lowering: a replacement of the death of a nontoken creature an opponent controls', () => {
    const replacement = VALENTIN.faces[0]?.abilities.find((a) => a.kind === 'replacement');
    expect(replacement).toMatchObject({
      replacement: {
        kind: 'wouldDie',
        instead: 'exile',
        what: { types: ['creature'], controller: 'opponent', token: false },
        alsoMayPay: {
          cost: [{ kind: 'mana', symbols: ['2'] }],
          count: 1,
          token: { kind: 'custom' },
        },
      },
    });
  });

  const board = () =>
    scenario({ seats: 3 })
      .define(VALENTIN)
      .seat(0)
      .hand(BOLT)
      .library(...LIBRARY)
      .battlefield(VALENTIN.name)
      .battlefield('Mountain')
      .battlefield('Plains')
      .battlefield('Plains')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('an opponent creature that would die is exiled and you may pay {2} for a Pest', () => {
    const g = board();
    // Seat 0 bolts the Bears of seat 2: a third seat's creature is an opponent's, too.
    g.act(0).cast(BOLT, { targets: [{ name: BEARS, seat: 2 }], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 2 });
    // The reflexive ability is on the stack; resolving it asks to pay.
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.expect.derived('Pest', { types: ['creature'] });
  });

  test('declining the payment makes no token', () => {
    const g = board();
    g.act(0).cast(BOLT, { targets: [{ name: BEARS, seat: 1 }], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.passAll();
    g.act(0).decline();
    expect(Object.values(g.state.objects).some((o) => o.token !== null)).toBe(false);
  });

  test('your own creature dies as usual', () => {
    const g = scenario({ seats: 3 })
      .define(VALENTIN)
      .seat(0)
      .hand(BOLT)
      .library(...LIBRARY)
      .battlefield(VALENTIN.name)
      .battlefield(BEARS)
      .battlefield('Mountain')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });
});
