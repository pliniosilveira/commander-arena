// Apprentice Necromancer, Cauldron Dance, Mystifying Maze and Body Double (Arcane Wizardry deck, issue 214): the REAL Oracle text (the corpus's golden.jsonl) goes through the
// grammar as a card with no override and is played through applyAction, on 2 and 3 seats. Pins: CR 603.7 and 603.7c (the delayed abilities are about the permanent put onto the
// battlefield, a new object, CR 400.7), CR 701.21a (only the permanent's controller sacrifices it), CR 614.12 and 707.2 (the copy of a card in a graveyard), CR 602.5 and 603.3.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const NECROMANCER = real('Apprentice Necromancer');
const DANCE = real('Cauldron Dance');
const MAZE = real('Mystifying Maze');
const DOUBLE = real('Body Double');
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const ELVES = 'Llanowar Elves';
const FILLER = Array.from({ length: 12 }, () => 'Mountain');
const SWAMPS = ['Swamp', 'Swamp', 'Swamp', 'Mountain', 'Mountain', 'Mountain'];

/** Passes to the end step, ordering the two delayed abilities of the Dance if asked, and resolves them. */
function endStep(g: ReturnType<ReturnType<typeof scenario>['build']>) {
  g.advanceTo('end');
  if (g.state.pending?.kind === 'orderTriggers') g.act(0).orderTriggers(0, 1);
  g.passAll();
}

test('the four cards are valid', () => {
  for (const card of [NECROMANCER, DANCE, MAZE, DOUBLE]) expect(validateCard(card)).toEqual([]);
});

describe.each([2, 3] as const)('Apprentice Necromancer with %i seats', (seats) => {
  const build = () => {
    let b = scenario({ seats })
      .define(NECROMANCER)
      .seat(0)
      .library(...FILLER)
      .battlefield(NECROMANCER.name, 'Swamp')
      .graveyard(ANGEL);
    for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('the card comes back with haste and is sacrificed at the next end step', () => {
    const g = build();
    g.act(0).activate(NECROMANCER.name, { targets: [ANGEL], pay: true });
    g.expect.zone(NECROMANCER.name, 'graveyard');
    g.passAll();
    g.expect.zone(ANGEL, 'battlefield');
    g.expect.derived(ANGEL, { keywords: ['flying', 'vigilance', 'haste'] });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(ANGEL, 'graveyard');
    g.expect.invariants();
  });
});

describe.each([2, 3] as const)('Cauldron Dance with %i seats', (seats) => {
  const build = (hand: readonly string[] = [DANCE.name, BEARS]) => {
    let b = scenario({ seats })
      .define(DANCE)
      .seat(0)
      .library(...FILLER)
      .hand(...hand)
      .battlefield(...SWAMPS)
      .graveyard(ANGEL);
    for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2).library(...FILLER);
    return b.at('declareAttackers', { active: 0, turn: 3 }).build();
  };

  test('it cannot be cast outside combat', () => {
    let b = scenario({ seats })
      .define(DANCE)
      .seat(0)
      .library(...FILLER)
      .hand(DANCE.name)
      .battlefield(...SWAMPS)
      .graveyard(ANGEL);
    for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    expect(g.act(0).try.cast(DANCE.name).ok).toBe(false);
    // The same action is accepted during combat.
    expect(build([DANCE.name]).act(0).try.cast(DANCE.name).ok).toBe(true);
  });

  test('the graveyard card returns to the hand and the card put from the hand is sacrificed', () => {
    const g = build();
    g.act(0).cast(DANCE.name, { targets: [ANGEL], pay: true });
    g.passAll();
    g.act(0).chooseCards(BEARS);
    g.expect.derived(ANGEL, { keywords: ['flying', 'vigilance', 'haste'] });
    g.expect.derived(BEARS, { keywords: ['haste'] });
    endStep(g);
    g.expect.zone(ANGEL, 'hand');
    g.expect.zone(BEARS, 'graveyard');
    g.expect.invariants();
  });

  test('declining the put leaves the returned creature to go back to the hand only', () => {
    const g = build();
    g.act(0).cast(DANCE.name, { targets: [ANGEL], pay: true });
    g.passAll();
    g.act(0).chooseCards();
    endStep(g);
    g.expect.zone(ANGEL, 'hand');
    g.expect.zone(BEARS, 'hand');
  });

  test('with no creature card in hand only the graveyard creature is brought back', () => {
    const g = build([DANCE.name]);
    g.act(0).cast(DANCE.name, { targets: [ANGEL], pay: true });
    g.passAll();
    g.expect.zone(ANGEL, 'battlefield');
    endStep(g);
    g.expect.zone(ANGEL, 'hand');
  });
});

describe.each([2, 3] as const)('Mystifying Maze with %i seats', (seats) => {
  const build = () => {
    let b = scenario({ seats })
      .define(MAZE)
      .seat(0)
      .library(...FILLER)
      .battlefield(MAZE.name, 'Plains', 'Plains', 'Plains', 'Plains');
    for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2).library(...FILLER);
    return b.seat(1).battlefield(BEARS).at('precombatMain', { active: 1, turn: 4 }).build();
  };

  test('the attacker is exiled and returns tapped under its owner at the next end step', () => {
    const g = build();
    // Seat 1 attacks the player with the Maze (or any other player on a bigger table).
    g.advanceTo('declareAttackers');
    g.act(1).attack(BEARS, { player: 0 });
    g.act(1).pass();
    for (let s = 2; s < seats; s += 1) g.act(s as 2).pass();
    g.act(0).activate(MAZE.name, { ability: 1, targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.tapped(BEARS);
    g.expect.life(0, 40);
    g.expect.invariants();
  });
});

describe.each([2, 3] as const)('Body Double with %i seats', (seats) => {
  const last = (seats - 1) as 1 | 2;
  const build = () => {
    let b = scenario({ seats })
      .define(DOUBLE)
      .seat(0)
      .library(...FILLER)
      .hand(DOUBLE.name)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island')
      .graveyard(ELVES);
    for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2).library(...FILLER);
    return b.seat(last).graveyard(ANGEL).seat(0).at('precombatMain', { active: 0 }).build();
  };

  test('it enters as a copy of a creature card in any graveyard, which stays there', () => {
    const g = build();
    g.act(0).cast(DOUBLE.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: ANGEL, zone: 'graveyard', seat: last });
    g.expect.derived(DOUBLE.name, { subtypes: ['Angel'], keywords: ['flying', 'vigilance'] });
    g.expect.pt(DOUBLE.name, 4, 4);
    g.expect.zone(ANGEL, 'graveyard', { seat: last });
    g.expect.invariants();
  });

  test('choosing none leaves a 0/0 that dies', () => {
    const g = build();
    g.act(0).cast(DOUBLE.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents();
    g.expect.zone(DOUBLE.name, 'graveyard', { seat: 0 });
  });
});

describe('the new wordings are read only whole', () => {
  test.each([
    // A plain copy of a card in a graveyard is read; another owner or a duration is not.
    "You may have ~ enter as a copy of any creature card in an opponent's graveyard.",
    'You may have ~ enter as a copy of any creature card in a graveyard until end of turn.',
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'creature').text).toBe(text);
  });

  test.each([
    'You may put a creature card from your hand onto the battlefield. You sacrifice it at the beginning of the next end step.',
    'Destroy target creature. Its controller sacrifices it at the beginning of the next end step.',
    'Exile target creature. At the beginning of the next end step, return it to the battlefield with a +1/+1 counter on it under its owner’s control.',
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'instant').text).toBe(text);
  });

  test("the sacrifice of the card put is its controller's, whoever that is then", () => {
    expect(DANCE.faces[0]?.spell?.effect).toMatchObject({
      effects: expect.arrayContaining([
        {
          kind: 'delayedTrigger',
          at: { step: 'endStep', whose: 'each' },
          effect: { kind: 'sacrifice', objects: { kind: 'moved' }, byController: true },
        },
      ]),
    });
  });

  test('"sacrifice it" after a return is the new permanent (SYNTHETIC)', () => {
    const read = readAll(
      'Return target creature card from your graveyard to the battlefield. At the beginning of the next end step, sacrifice it.',
      'instant',
    );
    expect(read.spell?.effect).toMatchObject({
      effects: [
        { kind: 'moveToZone' },
        { kind: 'delayedTrigger', effect: { kind: 'sacrifice', objects: { kind: 'moved' } } },
      ],
    });
  });
});
