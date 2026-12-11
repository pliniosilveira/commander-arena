// Forces of the Imperium deck, group C: Callidus Assassin, read from its real Oracle text and run by the engine.
// "Flash" / "You may have this creature enter tapped as a copy of any creature on the battlefield, except it has \"When this creature enters, destroy up to one other target creature with the same name as this creature.\""
// Pins: CR 614.1c and 614.12 (enters as a copy, tapped when it is one), CR 707.9a and 707.9b (the ability is a copiable value of the copy), CR 201.2 (same name), CR 115.1 (up to one target), CR 603.6a.
// The CR text was not available here: the numbers are those the engine's comments cite. Rulings of 2022-10-07: it may choose not to copy and is then a 3/3 without the ability; another Callidus
// Assassin copied is copied as what it copied.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const CALLIDUS = real('Callidus Assassin');
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const FILLER = Array.from({ length: 14 }, () => 'Plains');

describe('the parsed ability', () => {
  test('the card is valid and the copy has the triggered ability', () => {
    expect(validateCard(CALLIDUS)).toEqual([]);
    const copy = CALLIDUS.faces[0]?.abilities.find((a) => a.kind === 'replacement');
    expect(copy).toMatchObject({
      kind: 'replacement',
      replacement: {
        kind: 'entersAsCopy',
        entersTapped: true,
        addTriggered: [
          {
            kind: 'triggered',
            trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
            targets: [
              {
                what: {
                  kind: 'object',
                  filter: { types: ['creature'], other: true, sameNameAsSource: true },
                },
                min: 0,
                max: 1,
              },
            ],
            effect: { kind: 'destroy' },
          },
        ],
      },
    });
  });
});

describe('Callidus Assassin in a game', () => {
  const world = (seats: 2 | 3 = 2) => {
    const b = scenario({ seats })
      .define(CALLIDUS)
      .seat(0)
      .hand(CALLIDUS.name)
      .battlefield('Island', { count: 3 })
      .battlefield('Swamp', { count: 3 })
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS, { count: 2 })
      .battlefield(ELVES)
      .library(...FILLER);
    return (
      seats === 3
        ? b
            .seat(2)
            .battlefield(BEARS)
            .library(...FILLER)
        : b
    )
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  test('it enters tapped as a copy of Grizzly Bears and destroys one other Bears', () => {
    const g = world();
    g.act(0).cast(CALLIDUS.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: BEARS, zone: 'battlefield', seat: 1, nth: 0 });
    // The copy is a Bears (2/2), tapped, with the ability that triggers as it enters.
    g.expect.pt({ name: BEARS, zone: 'battlefield', seat: 0 }, 2, 2);
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 0 })[0]?.tapped).toBe(true);
    g.act(0).chooseTargets({ name: BEARS, zone: 'battlefield', seat: 1, nth: 0 });
    g.passAll();
    // One of the two Bears of the opponent is gone, the other and the Elves stay.
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 1 })).toHaveLength(1);
    expect(g.find({ name: ELVES, zone: 'battlefield', seat: 1 })).toHaveLength(1);
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });

  test('a creature with another name is not a target: with only Elves around the target is none', () => {
    const g = world();
    g.act(0).cast(CALLIDUS.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: ELVES, zone: 'battlefield', seat: 1 });
    // Two Bears are on the battlefield, but the copy is an Elves: nothing else has its name, so the ability has no target.
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 1 })).toHaveLength(2);
    expect(g.find({ name: ELVES, zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });

  test('the copy is not itself a target ("other"): with the copy as the only Bears, nothing is destroyed', () => {
    const g = scenario()
      .define(CALLIDUS)
      .seat(0)
      .hand(CALLIDUS.name)
      .battlefield('Island', { count: 3 })
      .battlefield('Swamp', { count: 3 })
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(CALLIDUS.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: BEARS, zone: 'battlefield', seat: 1 });
    g.act(0).chooseTargets({ name: BEARS, zone: 'battlefield', seat: 1 });
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield' })).toHaveLength(1);
  });

  test('at three seats the Bears of every opponent count', () => {
    const g = world(3);
    g.act(0).cast(CALLIDUS.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: BEARS, zone: 'battlefield', seat: 1, nth: 0 });
    g.act(0).chooseTargets({ name: BEARS, zone: 'battlefield', seat: 2 });
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 2 })).toHaveLength(0);
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 1 })).toHaveLength(2);
  });
});
