// The Rebellion Rising deck (issue 153), group 2: the attack triggers of Glimmer Lens ("Whenever equipped creature and at least one other creature attack, draw a card", CR 508.1,
// 301.5a, 603.2c) and Hexplate Wallbreaker ("Whenever equipped creature attacks, if it's the first combat phase of the turn, untap each attacking creature. After this phase, there is an
// additional combat phase.", CR 500.8, 506.1, 603.4, 701.26a), run as the real Oracle text is written. The "For Mirrodin!" line of both cards is another group's, so the Equipment here is a
// SYNTHETIC card with the rest of the real text, imported through the grammar, and attached in the scenario. Every opponent test runs with three seats.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 10 }, () => 'Island');

const LENS = parsed(
  'SYNTHETIC Parsed Lens',
  'Artifact — Equipment',
  'Whenever equipped creature and at least one other creature attack, draw a card.\nEquip {1}{W}',
  { manaCost: '{1}{W}', colors: ['W'] },
);
const WALLBREAKER = parsed(
  'SYNTHETIC Parsed Wallbreaker',
  'Artifact — Equipment',
  "Equipped creature gets +2/+2.\nWhenever equipped creature attacks, if it's the first combat phase of the turn, untap each attacking creature. After this phase, there is an additional combat phase.\nEquip {3}{R}",
  { manaCost: '{2}{R}', colors: ['R'] },
);

const handSize = (g: ScenarioGame, seat: number) => g.state.seats[seat]?.hand.length ?? -1;

function table(equipment: typeof LENS) {
  return scenario({ seats: 3 })
    .define(equipment)
    .seat(0)
    .battlefield('Llanowar Elves', { label: 'host' })
    .battlefield(equipment.name, { attachedTo: 'host' })
    .battlefield(BEARS, { label: 'bear' })
    .battlefield('Giant Spider', { label: 'spider' })
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER);
}

function declare(g: ScenarioGame, attackers: readonly string[], player = 1): void {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers(attackers.map((attacker) => ({ attacker, target: { player } })));
}

describe('Glimmer Lens (CR 508.1, 301.5a, 603.2c)', () => {
  const board = () => table(LENS).at('precombatMain', { active: 0, turn: 3 }).build();

  test('the equipped creature and another creature attack: I draw a card', () => {
    const g = board();
    const before = handSize(g, 0);
    declare(g, ['host', 'bear']);
    g.passAll();
    expect(handSize(g, 0)).toBe(before + 1);
    g.expect.invariants();
  });

  test('the equipped creature and two others attack: still one card (one trigger for the declaration)', () => {
    const g = board();
    const before = handSize(g, 0);
    declare(g, ['host', 'bear', 'spider']);
    g.passAll();
    expect(handSize(g, 0)).toBe(before + 1);
  });

  test('the equipped creature attacks alone: nothing', () => {
    const g = board();
    const before = handSize(g, 0);
    declare(g, ['host']);
    g.passAll();
    expect(handSize(g, 0)).toBe(before);
  });

  test('two other creatures attack without the equipped creature: nothing', () => {
    const g = board();
    const before = handSize(g, 0);
    declare(g, ['bear', 'spider']);
    g.passAll();
    expect(handSize(g, 0)).toBe(before);
  });

  test('the Equipment attached to nothing: nothing', () => {
    const g = scenario({ seats: 3 })
      .define(LENS)
      .seat(0)
      .battlefield(LENS.name)
      .battlefield(BEARS, { label: 'bear' })
      .battlefield('Giant Spider', { label: 'spider' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const before = handSize(g, 0);
    declare(g, ['bear', 'spider']);
    g.passAll();
    expect(handSize(g, 0)).toBe(before);
  });

  test('the attackers need not attack the same player', () => {
    const g = board();
    const before = handSize(g, 0);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'host', target: { player: 1 } },
      { attacker: 'bear', target: { player: 2 } },
    ]);
    g.passAll();
    expect(handSize(g, 0)).toBe(before + 1);
  });
});

describe('Hexplate Wallbreaker (CR 500.8, 506.1, 603.4, 701.26a)', () => {
  const board = () => table(WALLBREAKER).at('precombatMain', { active: 0, turn: 3 }).build();

  test('the first combat phase: the attackers untap and an additional combat phase follows', () => {
    const g = board();
    declare(g, ['host', 'bear']);
    g.passAll();
    g.expect.tapped('host', false);
    g.expect.tapped('bear', false);
    g.expect.tapped('spider', false);
    expect(g.state.turn.addedPhases?.length).toBe(1);
    g.expect.invariants();
  });

  test('the additional combat phase: the creatures attack again and no third phase follows', () => {
    const g = board();
    declare(g, ['host']);
    g.passAll();
    g.advanceTo('endOfCombat');
    while (g.state.turn.phase === 'combat' && g.state.turn.step !== 'declareAttackers') {
      g.passAll();
    }
    expect(g.state.turn.phase).toBe('combat');
    g.act(0).declareAttackers([{ attacker: 'host', target: { player: 2 } }]);
    g.passAll();
    // This is the second combat phase of the turn: the condition is false, nothing untaps and nothing is added.
    g.expect.tapped('host', true);
    expect(g.state.turn.addedPhases?.length ?? 0).toBe(0);
  });

  test('the creature does not attack: nothing is added', () => {
    const g = board();
    declare(g, ['bear']);
    g.passAll();
    g.expect.tapped('bear', true);
    expect(g.state.turn.addedPhases?.length ?? 0).toBe(0);
  });
});
