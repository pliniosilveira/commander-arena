// Forbidden Orchard (issue 140, 20 Ways to Win deck, group G4): the REAL Oracle text of the card (golden.jsonl) goes through the grammar with no override and is
// played through applyAction. Pins: CR 106.12 (tapping a permanent for mana), CR 605.1b (an ability that triggers from it is a mana ability only when it adds
// mana, which this one does not, so it uses the stack: CR 603.2), CR 111.1 (a token is created by an effect, here for the chosen opponent).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const ORCHARD = real('Forbidden Orchard');
const FILLER = Array.from({ length: 8 }, () => 'Plains');

const board = (mine: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>) =>
  mine(
    scenario()
      .define(ORCHARD)
      .seat(0)
      .library(...FILLER),
  )
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 1 })
    .build();

describe('Forbidden Orchard: "Whenever you tap this land for mana, target opponent creates a 1/1 colorless Spirit creature token."', () => {
  test('the card is valid: a triggered ability that uses the stack, on tapsForMana of itself', () => {
    expect(validateCard(ORCHARD)).toEqual([]);
    const triggered = ORCHARD.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(triggered).toMatchObject({
      trigger: { kind: 'tapsForMana', who: 'you', what: { isSource: true } },
    });
  });

  test('tapping it for mana makes the mana and puts the trigger on the stack; the opponent then gets a Spirit', () => {
    const g = board((b) => b.seat(0).battlefield(ORCHARD.name));
    g.act(0).tapForMana(ORCHARD.name, { color: 'G' });
    g.expect.pool(0, 'G');
    g.expect.stack([`${ORCHARD.name} (ability)`]);
    g.passAll();
    g.expect.stack([]);
    g.expect.zone('Spirit', 'battlefield', { seat: 1, count: 1 });
    g.expect.noObject('Spirit', { seat: 0 });
    g.expect.invariants();
  });

  test('another land tapped for mana does not trigger it', () => {
    const g = board((b) => b.seat(0).battlefield(ORCHARD.name, 'Forest'));
    g.act(0).tapForMana('Forest');
    g.expect.stack([]);
  });
});
