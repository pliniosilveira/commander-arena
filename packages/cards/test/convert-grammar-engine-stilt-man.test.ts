// Stilt-Man, Towering Terror (Doom Prevails deck): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, is defined in an engine scenario and is
// played through applyAction at two, three and four seats. "Reach. Whenever one or more Villains you control deal combat damage to a player, gain control of target noncreature, nonland
// permanent that player controls until the end of your next turn. It gains "This permanent can't be sacrificed" until the end of your next turn."
// Pins: CR 603.2 and 510.2 (the trigger), CR 613.1b (control, layer 2) and 611.2a (the duration), CR 500.1 and 514.2 (the end of your next turn, through the opponents' turns), CR 701.21a and
// 101.2 (a permanent that can't be sacrificed is not sacrificed to pay a cost), CR 613.1f (the granted ability, layer 6).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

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

const STILT = real('Stilt-Man, Towering Terror');
const S = STILT.name;
const SNACK = parsed(
  'SYNTHETIC Snack Artifact',
  'Artifact',
  '{T}, Sacrifice this artifact: You gain 3 life.',
);
const BEARS = 'Grizzly Bears';
const LIB = Array.from({ length: 12 }, () => 'Plains');

test('the card is valid and grants the static ability until the end of your next turn', () => {
  expect(validateCard(STILT)).toEqual([]);
  const trigger = STILT.faces[0]?.abilities.find((a) => a.kind === 'triggered');
  const effect = trigger?.kind === 'triggered' ? trigger.effect : undefined;
  expect(effect?.kind).toBe('sequence');
  const [gain, grant] = effect?.kind === 'sequence' ? effect.effects : [];
  expect(gain).toMatchObject({ kind: 'gainControl', duration: 'untilEndOfYourNextTurn' });
  expect(grant).toMatchObject({
    kind: 'grantAbility',
    objects: { kind: 'target', id: 't1' },
    abilities: [{ kind: 'static', static: { kind: 'cantBeSacrificed' } }],
    duration: 'untilEndOfYourNextTurn',
  });
});

/** Seat 0 attacks `victim` with Stilt-Man; the trigger takes the victim's snack, and resolves. */
function steal(seats: 2 | 3 | 4, victim: 1 | 2 | 3): ScenarioGame {
  let b = scenario({ seats })
    .define(STILT)
    .define(SNACK)
    .seat(0)
    .library(...LIB)
    .battlefield(S);
  for (let s = 1; s < seats; s += 1) {
    b = b.seat(s as 1 | 2 | 3).library(...LIB);
    b = s === victim ? b.battlefield(SNACK.name, BEARS) : b.battlefield(BEARS);
  }
  const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
  g.advanceTo('declareAttackers');
  g.act(0).attack([S], { player: victim });
  g.advanceTo('combatDamage');
  return g;
}

const controllerOfSnack = (g: ScenarioGame, seat: 0 | 1 | 2 | 3): number | undefined =>
  g.view(seat).battlefield.find((o) => o.name === SNACK.name)?.controller;

describe('control and the grant last until the end of your next turn', () => {
  test.each([2, 3, 4] as const)(
    'at %i seats the snack is taken and cannot be sacrificed',
    (seats) => {
      const victim = (seats - 1) as 1 | 2 | 3;
      const g = steal(seats, victim);
      g.passAll();
      expect(controllerOfSnack(g, 0)).toBe(0);
      // Its new controller cannot pay "Sacrifice this artifact" (CR 701.21a, 101.2).
      g.expect.illegal(0, { activate: SNACK.name });
      g.expect.invariants();
      // The grizzly bears of the victim, a permanent that is a creature, were not a choice.
      g.expect.zone(BEARS, 'battlefield', { seat: victim });
    },
  );

  test('through the opponents turns and the whole of your next turn, then back to the owner', () => {
    const g = steal(2, 1);
    g.passAll();
    expect(controllerOfSnack(g, 0)).toBe(0);
    g.advanceTo('precombatMain', { turn: 4 });
    expect(controllerOfSnack(g, 1)).toBe(0);
    g.advanceTo('precombatMain', { turn: 5 });
    g.expect.step('precombatMain', { active: 0, turn: 5 });
    // It is still seat 0's: "the end of your next turn" is the end of turn 5.
    expect(controllerOfSnack(g, 1)).toBe(0);
    g.expect.illegal(0, { activate: SNACK.name });
    g.advanceTo('upkeep', { turn: 'next' });
    expect(controllerOfSnack(g, 1)).toBe(1);
    g.expect.invariants();
  });
});
