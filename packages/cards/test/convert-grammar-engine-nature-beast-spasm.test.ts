// Street Spasm (Nature of the Beast deck, issue 240): the REAL Oracle text of the golden corpus goes through the grammar with no override and is cast through applyAction.
// "Street Spasm deals X damage to target creature without flying you don't control. Overload {X}{X}{R}{R}".
// Pins: CR 702.96a (Overload: "target" becomes "each"), CR 107.3a (the X of an alternative cost is announced as the spell is cast, and each {X} is paid), CR 601.2f (the total cost).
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

const SPASM = real('Street Spasm');
const S = SPASM.name;
const BEARS = 'Grizzly Bears';

test('the card is valid', () => {
  expect(validateCard(SPASM)).toEqual([]);
});

const build = (mountains: number) =>
  scenario({ seats: 3 })
    .define(SPASM)
    .seat(0)
    .hand(S)
    .battlefield(...Array.from({ length: mountains }, () => 'Mountain'), BEARS)
    .seat(1)
    .battlefield(BEARS, 'Serra Angel')
    .seat(2)
    .battlefield(BEARS)
    .at('precombatMain', { active: 0 })
    .build();

describe('Street Spasm', () => {
  test('cast normally: X damage to one target creature without flying an opponent controls', () => {
    const g = build(3);
    g.act(0).cast(S, { targets: [{ name: BEARS, seat: 1 }], x: 2, pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    expect(g.state.objects[g.id({ name: BEARS, seat: 2 })]?.zone).toBe('battlefield');
  });

  test('overloaded with X = 2 costs {2}{2}{R}{R}: 2 damage to each creature without flying the caster does not control', () => {
    const g = build(6);
    g.act(0).cast(S, { alternative: 'overload', x: 2, pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.zone('Serra Angel', 'battlefield', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('each {X} is paid: five lands cannot overload it with X = 2, four can with X = 1', () => {
    expect(() => build(5).act(0).cast(S, { alternative: 'overload', x: 2, pay: true })).toThrow();
    const g = build(4);
    g.act(0).cast(S, { alternative: 'overload', x: 1, pay: true });
    g.passAll();
    g.expect.damage({ name: BEARS, seat: 1 }, 1);
    g.expect.damage({ name: BEARS, seat: 2 }, 1);
  });
});
