// "As ~ enters, choose left or right." and "Each player may attack only the nearest opponent in the chosen direction and planeswalkers controlled by that opponent." (Pramikon, Sky
// Rampart; CR 614.12a, 101.4, 508.1a, 803.1a, 803.1b). The card is SYNTHETIC: its text is the real lines of the card (the name replaced by ~), read by the parser and run through
// `applyAction` with the scenario DSL, with three and four seats.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILL = Array.from({ length: 8 }, () => 'Island');
const BEARS = 'Grizzly Bears';

describe('"As ~ enters, choose left or right." with "Each player may attack only the nearest opponent in the chosen direction ..."', () => {
  const rampart = parsed(
    'SYNTHETIC Sky Rampart',
    'Legendary Creature — Wall',
    'Flying, defender\nAs ~ enters, choose left or right.\nEach player may attack only the nearest opponent in the chosen direction and planeswalkers controlled by that opponent.',
    { manaCost: '{U}{R}{W}', power: '1', toughness: '5', colors: ['U', 'R', 'W'] },
  );

  test('reads as an entry choice of a direction and the static that reads it', () => {
    const abilities = rampart.faces[0]?.abilities ?? [];
    expect(abilities).toContainEqual({
      kind: 'replacement',
      replacement: { kind: 'asEntersChoose', what: 'direction' },
    });
    expect(abilities).toContainEqual({
      kind: 'static',
      static: { kind: 'attackOnlyNearestChosen' },
    });
  });

  /** `n` seats; seat 0 casts the card and answers `direction`; the attacker of seat 0 then tries `target`. */
  const attack = (n: number, direction: 'left' | 'right', target: number): boolean => {
    const b = scenario({ seats: n })
      .define(rampart)
      .seat(0)
      .hand(rampart.name)
      .battlefield('Island', 'Mountain', 'Plains')
      .battlefield(BEARS, { label: 'attacker' })
      .library(...FILL);
    for (let seat = 1; seat < n; seat += 1) b.seat(seat).library(...FILL);
    const g: ScenarioGame = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(rampart.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption(direction);
    g.expect.chosen(rampart.name, { direction });
    g.advanceTo('declareAttackers', { attack: false });
    return g.act(0).try.declareAttackers([{ attacker: 'attacker', target: { player: target } }]).ok;
  };

  test.each([
    { n: 4, direction: 'left', open: 1 },
    { n: 4, direction: 'right', open: 3 },
    { n: 3, direction: 'left', open: 1 },
    { n: 3, direction: 'right', open: 2 },
  ] as const)('$n seats, $direction: only seat $open may be attacked', ({ n, direction, open }) => {
    for (let target = 1; target < n; target += 1) {
      expect(attack(n, direction, target), `seat ${target}`).toBe(target === open);
    }
  });
});
