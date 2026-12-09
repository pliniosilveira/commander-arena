// Avengers Assemble deck (issue 82), group "statics": Heroic Sacrifice, read from its Oracle text by the grammar with no override and played through applyAction at three and four seats.
// Pins: CR 114.1 and 115.1 (the spell targets the creature, the delayed ability has a target slot of its own), CR 614.9 and 616.1 (a redirection effect: it covers the player and the creatures of
// the controller only), CR 603.7 and 603.10a (the delayed trigger "when that creature dies this turn" looks back), CR 122.1 (the counters it had are put on another creature).
// The card is SYNTHETIC: the text is the real Oracle text, the name and the mana cost are not.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { readAll } from './parser-p5-helpers';

const TEXT =
  "Choose target creature you control. Until end of turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead (if it's still on the battlefield). When that creature dies this turn, put its counters on up to one target creature you control and draw a card.";
const FILLER = Array.from({ length: 12 }, () => 'Plains');
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const V55 = 'SYNTHETIC Vanilla 5/5';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';

const sacrifice: CardDefinition = parsed('SYNTHETIC Parsed Heroic Sacrifice', 'Instant', TEXT, {
  manaCost: '{1}{W}',
  colors: ['W'],
});

/** Seat 1 has the spell, a 5/5, Bears with a +1/+1 counter and a planeswalker; the others have Bolts. */
function game(seats: 3 | 4 = 3): ScenarioGame {
  const b = scenario({ seats })
    .define(sacrifice)
    .seat(0)
    .library(...FILLER)
    .battlefield('Mountain', 'Mountain', 'Mountain')
    .hand(BOLT, BOLT)
    .seat(1)
    .library(...FILLER)
    .battlefield('Plains', 'Plains')
    .battlefield(V55, { label: 'big' })
    .battlefield(BEARS, { label: 'bears', counters: { '+1/+1': 1 } })
    .battlefield(WALKER, { label: 'walker' })
    .hand(sacrifice.name)
    .seat(2)
    .library(...FILLER)
    .battlefield('Mountain')
    .hand(BOLT);
  return (
    seats === 4
      ? b
          .seat(3)
          .library(...FILLER)
          .battlefield('Mountain')
          .hand(BOLT)
      : b
  )
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

/** Seat 0 passes, then seat 1 casts the spell on `chosen`. */
function cast(g: ScenarioGame, chosen: string): ScenarioGame {
  g.act(0).pass();
  g.act(1).cast(sacrifice.name, { pay: true, targets: [chosen] });
  g.passAll();
  return g;
}

describe('Heroic Sacrifice', () => {
  test('is valid, and the spell has one target slot: the chosen creature', () => {
    expect(validateCard(sacrifice)).toEqual([]);
    const effect = JSON.stringify(sacrifice.faces[0]?.spell);
    expect(effect).toContain('"kind":"redirectDamageTo"');
    expect(effect).toContain('"kind":"delayedDies"');
    expect(readAll(TEXT, 'instant').abilities).toEqual([]);
  });

  test.each([3, 4] as const)(
    'with %i seats, damage to you is dealt to the chosen creature instead',
    (seats) => {
      const g = cast(game(seats), 'big');
      g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
      g.passAll();
      g.expect.life(1, 40);
      g.expect.damage('big', 3);
      g.expect.invariants();
    },
  );

  test('damage to another creature you control is dealt to the chosen creature', () => {
    const g = cast(game(), 'big');
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: ['bears'] });
    g.passAll();
    g.expect.damage('bears', 0);
    g.expect.damage('big', 3);
  });

  test('damage to a planeswalker you control is not redirected: the effect covers creatures only', () => {
    const g = cast(game(), 'big');
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: ['walker'] });
    g.passAll();
    g.expect.damage('big', 0);
    g.expect.counters('walker', { loyalty: 1 });
  });

  test('damage to you or a creature of another player is not redirected', () => {
    const g = cast(game(), 'big');
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    g.expect.life(0, 37);
    g.expect.damage('big', 0);
  });

  test('when the chosen creature dies this turn, its counters go on the target creature and you draw a card', () => {
    const g = cast(game(), 'bears');
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.act(1).chooseTargets('big');
    g.passAll();
    g.expect.counters('big', { '+1/+1': 1 });
    g.expect.handSize(1, 1);
    g.expect.invariants();
  });

  test('the delayed trigger does nothing when another creature dies', () => {
    const g = cast(game(), 'big');
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.handSize(1, 0);
    g.expect.counters('big', {});
  });
});
