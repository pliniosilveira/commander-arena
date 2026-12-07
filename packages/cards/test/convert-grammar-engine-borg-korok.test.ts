// The We Are The Borg deck (issue 80): the real Korok, Liberated Rage (the golden corpus holds it) goes through the grammar with no override (NO_OVERRIDES), is validated and is played
// through applyAction. Pins: CR 207.2c (the ability word "Battlefront" is a label with no rules meaning), CR 508.1b and 508.6 (an opponent is attacked when a creature is declared as
// attacking the player; one creature attacking a planeswalker the opponent controls is not an attack on that player; each opponent counts once however many creatures attack them),
// CR 611.2a (the +X/+X lasts until end of turn and X is worked out as the ability resolves). Scryfall ruling of 2026-10-07: an opponent attacked only through a planeswalker is not
// counted. The tests use three seats (and so hold for any table of three or more): the amount reads each opponent of the controller, never a fixed "the other seat".
// The board is the engine's own fixtures (Grizzly Bears, Healer's Hawk, SYNTHETIC Vanilla Planeswalker). The CR text was not available: rule numbers are cited as the code already does.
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
  const card = cards.find((candidate) => candidate.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const KOROK = real('Korok, Liberated Rage');
const BEARS = 'Grizzly Bears';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('Korok, Liberated Rage is supported and validates', () => {
  test('validateCard', () => {
    expect(validateCard(KOROK)).toEqual([]);
  });

  test('the lowering: a trigger on its own attack that pumps the creatures of the controller by the opponents attacked', () => {
    const ability = KOROK.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(JSON.stringify(ability)).toContain('"opponentsAttackedThisTurn"');
  });
});

// Seat 0 controls Korok (2/2), two Grizzly Bears (2/2) and attacks; seats 1 and 2 have a Bears each (and seat 2 a planeswalker).
const table = () => {
  const g = scenario({ seats: 3 })
    .define(KOROK)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(KOROK.name, { label: 'korok' })
    .battlefield(BEARS, { label: 'bearA' })
    .battlefield(BEARS, { label: 'bearB' })
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS)
    .seat(2)
    .library(...LIBRARY)
    .battlefield(BEARS)
    .battlefield(WALKER, { label: 'walker' })
    .at('precombatMain')
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  return g;
};

const power = (g: ReturnType<typeof table>, label: string, value: number): void =>
  g.expect.pt(label, value, value);

describe('Korok attacks: creatures you control get +X/+X, X the opponents you attacked this turn', () => {
  test('only one opponent attacked, by three creatures: X is 1 (each opponent once)', () => {
    const g = table();
    g.act(0).declareAttackers([
      { attacker: 'korok', target: { player: 1 } },
      { attacker: 'bearA', target: { player: 1 } },
      { attacker: 'bearB', target: { player: 1 } },
    ]);
    g.passAll();
    power(g, 'korok', 3);
    power(g, 'bearA', 3);
    power(g, 'bearB', 3);
  });

  test('two opponents attacked: X is 2', () => {
    const g = table();
    g.act(0).declareAttackers([
      { attacker: 'korok', target: { player: 1 } },
      { attacker: 'bearA', target: { player: 2 } },
      { attacker: 'bearB', target: { player: 2 } },
    ]);
    g.passAll();
    power(g, 'korok', 4);
    power(g, 'bearA', 4);
    power(g, 'bearB', 4);
  });

  test('a planeswalker an opponent controls attacked, not the player: that opponent is not counted', () => {
    const g = table();
    g.act(0).declareAttackers([
      { attacker: 'korok', target: { player: 1 } },
      { attacker: 'bearA', target: 'walker' },
      { attacker: 'bearB', target: 'walker' },
    ]);
    g.passAll();
    power(g, 'korok', 3);
    power(g, 'bearA', 3);
  });

  test('only the planeswalker attacked: X is 0', () => {
    const g = table();
    g.act(0).declareAttackers([{ attacker: 'korok', target: 'walker' }]);
    g.passAll();
    power(g, 'korok', 2);
    power(g, 'bearA', 2);
  });
});
