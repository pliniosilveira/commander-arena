// From Cute to Brute, group E1 (Journey to Eternity // Atzal, Cave of Eternity): the real card goes through the grammar with no override, is validated and is played through
// applyAction. Pins CR 712.14a (a permanent put onto the battlefield transformed enters with its back face up), CR 603.10a (the "dies" ability looks back), CR 400.7 and CR 303.4f
// (the Aura card is a new object: as a land face it enters attached to nothing and chooses nothing).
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

const JOURNEY = real('Journey to Eternity');
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('Journey to Eternity // Atzal, Cave of Eternity', () => {
  test('is supported and validates', () => {
    expect(validateCard(JOURNEY)).toEqual([]);
  });

  test('the lowering: the creature comes back, then the Aura card, transformed', () => {
    const trigger = JOURNEY.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      trigger: { kind: 'dies', what: { kind: 'attached' } },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'moveToZone', objects: { kind: 'triggerCard' }, to: 'battlefield' },
          {
            kind: 'moveToZone',
            objects: { kind: 'thisCard' },
            to: 'battlefield',
            transformed: true,
          },
        ],
      },
    });
  });

  const board = () => {
    return scenario()
      .define(JOURNEY)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .battlefield(JOURNEY.name, { attachedTo: BEARS })
      .seat(1)
      .hand(BOLT)
      .library(...LIBRARY)
      .battlefield('Mountain')
      .at('precombatMain', { active: 1, turn: 1 })
      .build();
  };

  test('when the enchanted creature dies it returns under your control and the card returns as the land face', () => {
    const g = board();
    g.act(1).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(JOURNEY.name, 'battlefield', { seat: 0 });
    g.expect.derived(JOURNEY.name, { types: ['land'], supertypes: ['legendary'] });
    g.expect.attached(JOURNEY.name, null);
  });
});
