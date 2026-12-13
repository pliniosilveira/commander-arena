// Caged Sun: "Whenever a land's ability causes you to add one or more mana of the chosen color, add an additional one mana of that color." (a triggered mana ability, CR 605.1b)
// Pins: CR 106.12a, 605.4a (it resolves at once into the same pool), CR 607.2d (the color the permanent chose as it entered), CR 109.5 (you: only the controller's lands).
// The card is a SYNTHETIC probe built here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SUN = singleFace({
  name: 'SYNTHETIC Caged Probe',
  manaCost: ['6'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText:
    'SYNTHETIC: as this enters, choose a color. Whenever a land makes mana of the chosen color, add one more.',
  abilities: [
    { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'color' } },
    {
      kind: 'triggered',
      trigger: { kind: 'tappedForMana', what: { types: ['land'] }, by: 'you', chosenColor: true },
      effect: { kind: 'addMana', mana: { kind: 'chosenColor' } },
    } as Ability,
  ],
});

const LIB = Array.from({ length: 8 }, () => 'Plains');
const game = (seats: 2 | 3, chosen: 'G' | undefined, mine = 'Forest', active: 0 | 1 | 2 = 0) => {
  let b = scenario({ seats })
    .seat(0)
    .define(SUN)
    .library(...LIB)
    .battlefield(...(chosen === undefined ? [SUN.name] : []), mine);
  if (chosen !== undefined) b = b.battlefield(SUN.name, { chosen: { color: chosen } });
  for (let s = 1; s < seats; s += 1)
    b = b
      .seat(s as 1 | 2)
      .library(...LIB)
      .battlefield('Forest');
  return b.at('precombatMain', { active }).build();
};

describe('a land that makes the chosen color adds one more', () => {
  test('the probe card is valid', () => {
    expect(validateCard(SUN)).toEqual([]);
  });

  test.each([2, 3] as const)('a Forest with G chosen makes {G}{G} (%i seats)', (seats) => {
    const g = game(seats, 'G');
    g.act(0).tapForMana('Forest');
    g.expect.pool(0, 'GG');
    g.expect.invariants();
  });

  test('a land of another color adds nothing extra', () => {
    const g = game(2, 'G', 'Mountain');
    g.act(0).tapForMana('Mountain');
    g.expect.pool(0, 'R');
  });

  test('with no color chosen it never triggers', () => {
    const g = game(2, undefined);
    g.act(0).tapForMana('Forest');
    g.expect.pool(0, 'G');
  });

  test("an opponent's land adds nothing for my permanent (3 seats)", () => {
    const g = game(3, 'G', 'Forest', 2);
    g.act(2).tapForMana('Forest');
    g.expect.pool(2, 'G');
    g.expect.pool(0, '');
  });
});
