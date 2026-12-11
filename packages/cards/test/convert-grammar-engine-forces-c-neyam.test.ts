// Forces of the Imperium deck, group C: Neyam Shai Murad, read from its real Oracle text and run by the engine.
// "Whenever ~ deals combat damage to a player, you may have that player return target permanent card from their graveyard to their hand. If you do, that player chooses a permanent card in your graveyard, then you put it onto the battlefield under your control."
// Pins: CR 603.2 (trigger), CR 115.1 (target), CR 608.2c and 608.2d (a "may" and "if you do"), CR 110.2a (put onto the battlefield under your control). The CR text was not available here:
// the numbers are those the engine's comments cite.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const NEYAM = real('Neyam Shai Murad');
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const FILLER = Array.from({ length: 10 }, () => 'Plains');

describe('the parsed ability', () => {
  test('the card is valid and the trigger is a may, then a chosen move by the damaged player', () => {
    expect(validateCard(NEYAM)).toEqual([]);
    const trig = NEYAM.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(JSON.stringify(trig)).toContain('"chosenBy":"triggerPlayer"');
    expect(JSON.stringify(trig)).toContain('"movedAtLeast"');
  });
});

describe('Neyam Shai Murad in a game', () => {
  const world = (seats: 2 | 3 = 2) => {
    const b = scenario({ seats })
      .define(NEYAM)
      .seat(0)
      .battlefield(NEYAM.name)
      .graveyard(ELVES, BEARS)
      .library(...FILLER)
      .seat(1)
      .graveyard(BEARS)
      .library(...FILLER);
    return (
      seats === 3
        ? b
            .seat(2)
            .graveyard(BEARS)
            .library(...FILLER)
        : b
    )
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  const hit = (g: ReturnType<typeof world>) => {
    g.advanceTo('declareAttackers');
    g.act(0).attack(NEYAM.name, { player: 1 });
    g.passAll();
    g.advanceTo('combatDamage');
  };

  test("accepted: the victim gets its card back, then picks one of the controller's for the controller", () => {
    const g = world();
    hit(g);
    g.passAll();
    g.act(0).accept();
    expect(g.find({ name: BEARS, zone: 'hand', seat: 1 })).toHaveLength(1);
    // The damaged player chooses the Elves from the controller's graveyard.
    g.act(1).chooseCards({ name: ELVES, zone: 'graveyard', seat: 0 });
    expect(g.find({ name: ELVES, zone: 'battlefield', seat: 0 })).toHaveLength(1);
    expect(g.find({ name: BEARS, zone: 'graveyard', seat: 0 })).toHaveLength(1);
  });

  test('declined: nothing returns and nothing is put onto the battlefield', () => {
    const g = world();
    hit(g);
    g.passAll();
    g.act(0).decline();
    expect(g.find({ name: BEARS, zone: 'graveyard', seat: 1 })).toHaveLength(1);
    expect(g.find({ name: ELVES, zone: 'battlefield', seat: 0 })).toHaveLength(0);
  });

  test('three seats: the damaged player is the one who chooses', () => {
    const g = world(3);
    g.advanceTo('declareAttackers');
    g.act(0).attack(NEYAM.name, { player: 2 });
    g.passAll();
    g.advanceTo('combatDamage');
    g.passAll();
    g.act(0).accept();
    g.act(2).chooseCards({ name: ELVES, zone: 'graveyard', seat: 0 });
    expect(g.find({ name: ELVES, zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });
});
