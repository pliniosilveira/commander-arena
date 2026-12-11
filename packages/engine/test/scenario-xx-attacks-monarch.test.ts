// The Spear of Bashenga and M'Baku, Jabari Chieftain (Wakanda Forever deck): "Whenever [a creature] attacks the monarch, ..." (an event condition) and "Whenever a creature attacks one
// of your opponents, if that player is the monarch, ..." (an intervening "if"), in a three-player game.
// Pins: CR 725.1 (the monarch is one player, now), CR 508.1b and 508.6 (a creature attacks a player only when declared as attacking that player, not their planeswalker), CR 603.2
// (the trigger is part of the event, read once as the attack is declared), CR 603.4 (an intervening "if" is read as the ability triggers and again as it resolves), CR 603.2 (one
// trigger for each creature) and "that player" (the player attacked, not the attacking player).
// Cards: the SYNTHETIC cards of this file, the SYNTHETIC Vanilla Planeswalker and the real Grizzly Bears, Healer's Hawk.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const HUNTER = 'SYNTHETIC Monarch Hunter';
const CHIEFTAIN = 'SYNTHETIC Monarch Chieftain';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const BEARS = 'Grizzly Bears';
const HAWK = "Healer's Hawk";
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

// "Whenever ~ attacks the monarch, destroy target tapped nonland permanent that player controls."
const hunter = singleFaceCard({
  name: HUNTER,
  manaCost: ['2', 'R'],
  types: ['creature'],
  subtypes: ['Human'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 2,
  toughness: 2,
  oracleText:
    'Whenever ~ attacks the monarch, destroy target tapped nonland permanent that player controls.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' }, at: 'player' },
      triggerCondition: { kind: 'attackedPlayerHasDesignation', designation: 'monarch' },
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: {
              zone: 'battlefield',
              notTypes: ['land'],
              tapped: true,
              controller: 'triggerAttackedPlayer',
            },
          },
        },
      ],
      effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
    },
  ],
});

// "Whenever a creature attacks one of your opponents, if that player is the monarch, that creature gets +1/+1 and gains trample until end of turn."
const chieftain = singleFaceCard({
  name: CHIEFTAIN,
  manaCost: ['1', 'G', 'G'],
  types: ['creature'],
  subtypes: ['Human'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 4,
  toughness: 3,
  oracleText:
    'Whenever a creature attacks one of your opponents, if that player is the monarch, that creature gets +1/+1 and gains trample until end of turn.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { types: ['creature'] }, at: 'opponent' },
      interveningIf: { kind: 'attackedPlayerHasDesignation', designation: 'monarch' },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'modifyPt',
            objects: { kind: 'triggerSubject' },
            power: 1,
            toughness: 1,
            duration: 'untilEndOfTurn',
          },
          {
            kind: 'grantKeyword',
            objects: { kind: 'triggerSubject' },
            keyword: { kind: 'trample' },
            duration: 'untilEndOfTurn',
          },
        ],
      },
    },
  ],
});

describe('the cards are valid', () => {
  test.each([hunter, chieftain])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });

  test('attackedPlayerHasDesignation is read only for an attacks trigger at a player', () => {
    const face = chieftain.faces[0];
    if (face === undefined) throw new Error('no face');
    const ability = face.abilities[0];
    if (ability?.kind !== 'triggered') throw new Error('not triggered');
    const withTrigger = (trigger: unknown) =>
      ({ ...chieftain, faces: [{ ...face, abilities: [{ ...ability, trigger }] }] }) as never;
    expect(
      validateCard(withTrigger({ kind: 'attacks', what: { types: ['creature'] } })).length,
    ).toBeGreaterThan(0);
    expect(
      validateCard(withTrigger({ kind: 'attacks', what: { types: ['creature'] }, at: 'you' }))
        .length,
    ).toBeGreaterThan(0);
    expect(
      validateCard(withTrigger({ kind: 'attacks', what: { types: ['creature'] }, at: 'player' })),
    ).toEqual([]);
    expect(
      validateCard(withTrigger({ kind: 'dies', what: { types: ['creature'] } })).length,
    ).toBeGreaterThan(0);
  });
});

const table = (
  active: number,
  monarch: number | null,
  tapped: { readonly seat1?: boolean; readonly seat2?: boolean } = {},
  mine: readonly string[] = [HUNTER, CHIEFTAIN, BEARS],
): ScenarioGame =>
  scenario({ seats: 3 })
    .seat(0)
    .define(hunter)
    .define(chieftain)
    .library(...LIBRARY)
    .battlefield(...mine)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS, { tapped: tapped.seat1 === true })
    .battlefield(HAWK, 'Forest', 'Forest')
    .seat(2)
    .library(...LIBRARY)
    .battlefield(WALKER, 'Island')
    .battlefield(BEARS, { tapped: tapped.seat2 === true })
    .at('precombatMain', { active, ...(monarch === null ? {} : { monarch }) })
    .build();

describe('"Whenever ~ attacks the monarch, destroy target tapped nonland permanent that player controls" (CR 725.1, 508.1b, 603.2)', () => {
  test('attacking the monarch destroys a tapped nonland permanent of the monarch', () => {
    const g = table(0, 1, { seat1: true }, [HUNTER]);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: HUNTER, target: { player: 1 } }]);
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('attacking a player who is not the monarch does not trigger it', () => {
    const g = table(0, 1, { seat1: true, seat2: true }, [HUNTER]);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: HUNTER, target: { player: 2 } }]);
    g.expect.stack([]);
  });

  test('with no monarch it does not trigger', () => {
    const g = table(0, null, { seat1: true }, [HUNTER]);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: HUNTER, target: { player: 1 } }]);
    g.expect.stack([]);
  });

  test("an attack on the monarch's planeswalker is not an attack on the monarch (CR 508.6)", () => {
    const g = table(0, 2, { seat2: true }, [HUNTER]);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: HUNTER, target: WALKER }]);
    g.expect.stack([]);
  });

  test('the target is a permanent of the monarch, not of the other opponent (that player)', () => {
    const g = table(0, 1, { seat2: true }, [HUNTER]);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: HUNTER, target: { player: 1 } }]);
    // Seat 1 has nothing tapped and seat 2's tapped Bears is not "that player's": there is no legal target.
    g.expect.stack([]);
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
  });
});

describe('"if that player is the monarch" (CR 603.4)', () => {
  test('a creature attacking the monarch gets +1/+1 and trample until end of turn', () => {
    const g = table(0, 1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BEARS, target: { player: 1 } }]);
    g.passAll();
    g.expect.pt({ name: BEARS, seat: 0 }, 3, 3);
    g.expect.derived({ name: BEARS, seat: 0 }, { keywords: ['trample'] });
    g.expect.invariants();
  });

  test('a creature attacking another opponent gets nothing, and neither does one that attacks the controller', () => {
    const g = table(0, 1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BEARS, target: { player: 2 } }]);
    g.expect.stack([]);
    g.expect.pt({ name: BEARS, seat: 0 }, 2, 2);
  });

  test("another player's creatures attacking a monarch who is an opponent of the controller get it too", () => {
    const g = table(1, 2);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).declareAttackers([
      { attacker: BEARS, target: { player: 2 } },
      { attacker: HAWK, target: { player: 0 } },
    ]);
    g.passAll();
    g.expect.pt({ name: BEARS, seat: 1 }, 3, 3);
    // The Hawk attacks the controller, who is not one of its own opponents: no trigger for it.
    g.expect.pt({ name: HAWK, seat: 1 }, 1, 1);
  });

  test('the player attacked stays with the ability on the stack, so the "if" is read again as it resolves (CR 603.4)', () => {
    const g = table(0, 1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BEARS, target: { player: 1 } }]);
    const top = g.state.stack[g.state.stack.length - 1];
    expect(top === undefined ? undefined : g.state.objects[top]?.stack?.triggerAttacked).toEqual([
      1,
    ]);
  });
});
