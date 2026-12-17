// "Exalted / Whenever a creature you control attacks alone, if it's the first combat phase of the turn, untap that creature. After this phase, there is an additional combat phase." (Finest Hour
// deck-support group, CR 702.83a, 603.4, 506.1, 500.8, 701.26a): the attack trigger names the lone attacker as "that creature" (`untap` of the creature the trigger is about), and the added combat
// phase comes after the one it was declared in. The card is SYNTHETIC (a made-up name and cost) with the real Oracle text, imported through the grammar. Every test runs with three seats.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const HOUR = parsed(
  'SYNTHETIC Parsed Finest Hour',
  'Enchantment',
  "Exalted\nWhenever a creature you control attacks alone, if it's the first combat phase of the turn, untap that creature. After this phase, there is an additional combat phase.",
  { manaCost: '{G}', colors: ['G'] },
);
const FILLER = Array.from({ length: 10 }, () => 'Island');

function board() {
  return scenario({ seats: 3 })
    .define(HOUR)
    .seat(0)
    .battlefield(HOUR.name)
    .battlefield('Grizzly Bears', { label: 'bear' })
    .battlefield('Giant Spider', { label: 'spider' })
    .library(...FILLER)
    .seat(1)
    .battlefield('Llanowar Elves', { label: 'theirs' })
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

function declare(g: ScenarioGame, attackers: readonly string[], player = 1): void {
  g.act(0).declareAttackers(attackers.map((attacker) => ({ attacker, target: { player } })));
  // Exalted and the trigger of the card both trigger for a creature that attacks alone: put them on the stack in either order (CR 603.3b)
  if (g.state.pending?.kind === 'orderTriggers') g.act(0).orderTriggers(0, 1);
}

describe('Finest Hour (CR 702.83a, 603.4, 506.1, 500.8)', () => {
  test('the grammar reads Exalted and a trigger with an intervening "if"', () => {
    const abilities = HOUR.faces[0]?.abilities ?? [];
    expect(abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'exalted')).toBe(true);
    expect(abilities.some((a) => a.kind === 'triggered' && a.interveningIf !== undefined)).toBe(
      true,
    );
  });

  test('"untap that creature" names the attacker of an attack trigger, and still nothing after a death (CR 400.7)', () => {
    const read = (text: string) =>
      parseOnly(
        syntheticCard({
          name: 'SYNTHETIC Untap Probe',
          typeLine: 'Enchantment',
          manaCost: '{G}',
          oracleText: text,
        }),
      ).support.status;
    expect(read('Whenever a creature you control attacks, untap that creature.')).toBe('supported');
    expect(read('Whenever a creature you control dies, untap that creature.')).toBe('unsupported');
  });

  test('a creature attacks alone in the first combat phase: it untaps and an additional combat phase follows', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    declare(g, ['bear']);
    g.passAll();
    g.expect.tapped('bear', false);
    expect(g.state.turn.addedPhases?.length).toBe(1);
    g.expect.invariants();
  });

  test('the additional phase comes right after this one: the lone attacker attacks again, and no third phase follows', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    declare(g, ['bear']);
    g.passAll();
    g.advanceTo('endOfCombat');
    while (g.state.turn.phase === 'combat' && g.state.turn.step !== 'declareAttackers') {
      g.passAll();
    }
    expect(g.state.turn.phase).toBe('combat');
    declare(g, ['bear'], 2);
    g.passAll();
    // the second combat phase of the turn: the "if" is false, so nothing untaps and nothing is added (CR 603.4)
    g.expect.tapped('bear', true);
    expect(g.state.turn.addedPhases?.length ?? 0).toBe(0);
  });

  test('two creatures attack: it does not trigger', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    declare(g, ['bear', 'spider']);
    g.passAll();
    g.expect.tapped('bear', true);
    g.expect.tapped('spider', true);
    expect(g.state.turn.addedPhases?.length ?? 0).toBe(0);
  });

  test("another player's creature attacking alone does not trigger it", () => {
    const g = scenario({ seats: 3 })
      .define(HOUR)
      .seat(0)
      .battlefield(HOUR.name)
      .library(...FILLER)
      .seat(1)
      .battlefield('Grizzly Bears', { label: 'theirs' })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 4 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).declareAttackers([{ attacker: 'theirs', target: { player: 0 } }]);
    g.passAll();
    g.expect.tapped('theirs', true);
    expect(g.state.turn.addedPhases?.length ?? 0).toBe(0);
  });

  test('Exalted still gives the lone attacker +1/+1 (CR 702.83a)', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    declare(g, ['bear']);
    g.passAll();
    g.expect.pt('bear', 3, 3);
  });
});
