// Damocles Base, Sword of Kang (Doom Prevails deck): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, is defined in an engine scenario and is
// played through applyAction at two, three and four seats. "Whenever ~ deals combat damage to a player, that player faces a villainous choice — They sacrifice a nontoken creature of their
// choice, or they lose 2 life and you draw two cards."
// Pins: CR 701.55a (Face a Villainous Choice: the player chooses one option and all actions of it are performed), 701.55b (an impossible option may still be chosen: as much as possible is done),
// CR 603.2 and 510.2 (the trigger), CR 701.21a (sacrifice: the player chooses what to sacrifice), CR 119.3 (life loss), CR 121.1 (draw), CR 702.122 (Crew).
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

const DAMOCLES = real('Damocles Base, Sword of Kang');
const D = DAMOCLES.name;
const CREWER = parsed('SYNTHETIC Big Crewer', 'Creature — Human', '', {
  power: '3',
  toughness: '3',
});
const BEARS = 'Grizzly Bears';
const SACRIFICE = 'They sacrifice a nontoken creature of their choice';
const LOSE = 'They lose 2 life and you draw two cards';

test('the card is valid and the choice is the opponent the damage went to', () => {
  expect(validateCard(DAMOCLES)).toEqual([]);
  const trigger = DAMOCLES.faces[0]?.abilities.find((a) => a.kind === 'triggered');
  const effect = trigger?.kind === 'triggered' ? trigger.effect : undefined;
  expect(effect?.kind).toBe('chooseOne');
  expect(effect?.kind === 'chooseOne' && effect.chooser).toEqual({ kind: 'triggerPlayer' });
  expect(effect?.kind === 'chooseOne' && effect.options.map((o) => o.label)).toEqual([
    SACRIFICE,
    LOSE,
  ]);
});

function hit(seats: 2 | 3 | 4, victim: 1 | 2 | 3, theirs: readonly string[]): ScenarioGame {
  let b = scenario({ seats })
    .define(DAMOCLES)
    .define(CREWER)
    .seat(0)
    .library('Plains', 'Plains', 'Plains', 'Plains')
    .battlefield(D, CREWER.name);
  for (let s = 1; s < seats; s += 1) {
    b = b.seat(s as 1 | 2 | 3).library('Plains', 'Plains', 'Plains', 'Plains');
    if (s === victim) b = b.battlefield(...theirs);
  }
  const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
  g.act(0).activate(D);
  g.passAll();
  g.advanceTo('declareAttackers');
  g.act(0).attack([D], { player: victim });
  g.advanceTo('combatDamage');
  g.passAll(); // the trigger resolves
  return g;
}

describe('the player dealt combat damage faces the choice', () => {
  test.each([2, 3, 4] as const)('at %i seats the victim, and nobody else, is asked', (seats) => {
    const victim = (seats - 1) as 1 | 2 | 3;
    const g = hit(seats, victim, [BEARS]);
    expect(g.state.pending?.kind).toBe('chooseOption');
    expect(g.state.pending?.seat).toBe(victim);
    expect(g.state.pending?.kind === 'chooseOption' && g.state.pending.options).toEqual([
      SACRIFICE,
      LOSE,
    ]);
  });

  test('sacrificing: they choose the creature, and lose no life; the controller draws nothing', () => {
    const g = hit(3, 2, [BEARS, 'Giant Spider']);
    const hand = g.state.seats[0]?.hand.length ?? 0;
    const life = g.state.seats[2]?.life ?? 0;
    g.act(2).chooseOption(SACRIFICE);
    expect(g.state.pending?.kind).toBe('choosePermanent');
    expect(g.state.pending?.seat).toBe(2);
    g.act(2).choosePermanents(BEARS);
    g.passAll();
    // Damocles dealt its 5 damage (CR 120.3) before the choice, so `life` is 35: the sacrifice cost no life.
    expect(g.state.seats[2]?.life).toBe(life);
    expect(g.state.seats[0]?.hand.length).toBe(hand);
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.zone('Giant Spider', 'battlefield', { seat: 2 });
    g.expect.invariants();
  });

  test('losing life: they lose 2 more life and the controller draws two cards', () => {
    const g = hit(4, 3, [BEARS]);
    const hand = g.state.seats[0]?.hand.length ?? 0;
    const life = g.state.seats[3]?.life ?? 0;
    g.act(3).chooseOption(LOSE);
    g.passAll();
    expect(g.state.seats[3]?.life).toBe(life - 2);
    expect(g.state.seats[0]?.hand.length).toBe(hand + 2);
    g.expect.zone(BEARS, 'battlefield', { seat: 3 });
    g.expect.invariants();
  });

  test('an option that cannot be done may still be chosen: with no creature, sacrificing does nothing (CR 701.55b)', () => {
    const g = hit(2, 1, []);
    const hand = g.state.seats[0]?.hand.length ?? 0;
    const life = g.state.seats[1]?.life ?? 0;
    g.act(1).chooseOption(SACRIFICE);
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(life);
    expect(g.state.seats[0]?.hand.length).toBe(hand);
    g.expect.invariants();
  });
});
