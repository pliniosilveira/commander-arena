// The Beamtown Bullies: "{T}: Target opponent whose turn it is puts target nonlegendary creature card from your graveyard onto the battlefield under their control. It gains haste. Goad it.
// At the beginning of the next end step, exile it." The controller of the ability picks the active opponent and a card of their own graveyard; that opponent puts it onto the battlefield,
// so it enters under THEIR control (`moveToZone.controlledBy`), and the controller of the ability goads it.
// Pins: CR 115.1 (targets chosen as the ability goes on the stack; "whose turn it is" leaves none on the controller's own turn), CR 500.1 (the active player), CR 110.2a (the player who
// puts it controls it, not the one controlling the ability), CR 400.7 (the new object, the one "it" names), CR 701.15a-b (goad: by the controller of the ability, until their next turn;
// attacks each combat if able, and a player other than the goader if able), CR 603.7 (the delayed trigger exiles it at the next end step), CR 608.2b (a target gone: nothing happens).
// Card: the SYNTHETIC "Test Bullies" of this file (the AST is what the parser makes of the real text); Grizzly Bears is a real fixture.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { attackCandidates } from '../src/rules/combat-legality';
import { controllerOf } from '../src/rules/control';
import { goadersOf } from '../src/rules/goad';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const BULLIES = 'SYNTHETIC Test Bullies';
const BEARS = 'Grizzly Bears';
const KING = 'SYNTHETIC Legendary King';

const bullies = singleFaceCard({
  name: BULLIES,
  manaCost: ['B', 'R', 'G'],
  types: ['creature'],
  supertypes: ['legendary'],
  colors: ['B', 'R', 'G'],
  colorIdentity: ['B', 'R', 'G'],
  power: 3,
  toughness: 3,
  oracleText:
    'Vigilance, haste\n{T}: Target opponent whose turn it is puts target nonlegendary creature card from your graveyard onto the battlefield under their control. It gains haste. Goad it. At the beginning of the next end step, exile it.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'vigilance' } },
    { kind: 'keyword', keyword: { kind: 'haste' } },
    {
      kind: 'activated',
      cost: [{ kind: 'tap' }],
      targets: [
        { id: 't1', what: { kind: 'player', filter: 'opponentWhoseTurn' } },
        {
          id: 't2',
          what: {
            kind: 'object',
            filter: {
              zone: 'graveyard',
              types: ['creature'],
              notSupertypes: ['legendary'],
              controller: 'you',
            },
          },
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'moveToZone',
            objects: { kind: 'target', id: 't2' },
            to: 'battlefield',
            controlledBy: { kind: 'target', id: 't1' },
          },
          {
            kind: 'grantKeyword',
            objects: { kind: 'moved' },
            keyword: { kind: 'haste' },
            duration: 'permanent',
          },
          { kind: 'goad', objects: { kind: 'moved' } },
          {
            kind: 'delayedTrigger',
            at: { step: 'endStep', whose: 'each' },
            effect: { kind: 'exile', objects: { kind: 'moved' } },
          },
        ],
      },
    },
  ],
});

const king = singleFaceCard({
  name: KING,
  manaCost: ['2', 'G'],
  types: ['creature'],
  supertypes: ['legendary'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 2,
  toughness: 2,
  oracleText: '',
});

/** Three seats, seat 1's precombat main phase; seat 0 holds the Bullies and has Bears and a legendary king in the graveyard. */
const board = (): ScenarioGame =>
  scenario({ seats: 3 })
    .define(bullies)
    .define(king)
    .seat(0)
    .battlefield(BULLIES)
    .graveyard(BEARS, KING)
    .library('Island', 'Island', 'Island')
    .seat(1)
    .library('Island', 'Island', 'Island')
    .seat(2)
    .library('Island', 'Island', 'Island')
    .at('precombatMain', { active: 1, priority: 0 })
    .build();

const put = (g: ScenarioGame, seat: 1 | 2 = 1) => {
  g.act(0).activate(BULLIES, { targets: [{ player: seat }, BEARS] });
  g.passAll();
};

describe('the card is valid', () => {
  test('validateCard finds nothing wrong', () => {
    expect(validateCard(bullies)).toEqual([]);
  });
});

describe('the target: an opponent whose turn it is, and a nonlegendary creature card (CR 115.1, 500.1)', () => {
  test("on the controller's own turn there is no legal target: it cannot be activated", () => {
    const g = scenario({ seats: 3 })
      .define(bullies)
      .seat(0)
      .battlefield(BULLIES)
      .graveyard(BEARS)
      .library('Island', 'Island')
      .seat(1)
      .library('Island', 'Island')
      .seat(2)
      .library('Island', 'Island')
      .at('precombatMain', { active: 0 })
      .build();
    expect(g.act(0).try.activate(BULLIES).ok).toBe(false);
  });

  test("on an opponent's turn it can be activated at instant speed (the tap needs no sorcery timing)", () => {
    expect(board().act(0).try.activate(BULLIES).ok).toBe(true);
  });

  test('only the opponent whose turn it is can be the player: the other opponent is refused', () => {
    const g = board();
    expect(() => g.act(0).activate(BULLIES, { targets: [{ player: 2 }, BEARS] })).toThrow();
  });

  test('a legendary creature card cannot be the card', () => {
    const g = board();
    expect(() => g.act(0).activate(BULLIES, { targets: [{ player: 1 }, KING] })).toThrow();
  });
});

describe('the card enters under the control of the player who puts it (CR 110.2a, 400.7)', () => {
  test("it is the opponent's permanent and the controller's card, with haste", () => {
    const g = board();
    put(g);
    const id = g.id({ name: BEARS, zone: 'battlefield' });
    const obj = g.object(id);
    expect(controllerOf(g.state, obj)).toBe(1);
    expect(obj.owner).toBe(0);
    expect(g.view(1).battlefield.find((o) => o.id === id)?.keywords).toContain('haste');
    g.expect.noObject(BEARS, { zone: 'graveyard' });
    g.expect.invariants();
  });

  test('the legendary card stays in the graveyard and the Bullies are tapped (a tap cost, vigilance does not help)', () => {
    const g = board();
    put(g);
    g.expect.zone(KING, 'graveyard', { seat: 0 });
    expect(g.object(g.id(BULLIES)).tapped).toBe(true);
  });
});

describe('goad (CR 701.15a-b): by the controller of the ability, not the player who controls the creature', () => {
  test("it is goaded by seat 0 until seat 0's next turn", () => {
    const g = board();
    put(g);
    const id = g.id({ name: BEARS, zone: 'battlefield' });
    expect(goadersOf(g.state, id)).toEqual([0]);
  });

  test('with three seats it must attack, and only a player other than seat 0', () => {
    const g = board();
    put(g);
    const id = g.id({ name: BEARS, zone: 'battlefield' });
    // Seat 1 moves on to combat: the creature is required, and its only target is seat 2.
    g.advanceTo('declareAttackers', { attack: false });
    const d = g.state.pending;
    if (d?.kind !== 'declareAttackers')
      throw new Error(`expected declareAttackers, got ${d?.kind}`);
    expect([...d.mustAttack]).toEqual([id]);
    const targets = attackCandidates(g.state, 1).find((c) => c.attacker === id)?.targets;
    expect(targets).toEqual([{ kind: 'player', seat: 2 }]);
    expect(g.act(1).try.declareAttackers([]).ok).toBe(false);
  });
});

describe('"At the beginning of the next end step, exile it." (CR 603.7)', () => {
  test('the creature is exiled at the end step of the turn it was put onto the battlefield', () => {
    const g = board();
    put(g);
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('it is exiled even when the creature already attacked (the delayed trigger names the object)', () => {
    const g = board();
    put(g);
    g.advanceTo('declareAttackers', { attack: false });
    const id = g.id({ name: BEARS, zone: 'battlefield' });
    g.act(1).declareAttackers([{ attacker: BEARS, target: { player: 2 } }]);
    g.advanceTo('end');
    g.passAll();
    expect(g.state.objects[id]).toBeUndefined();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
  });
});

describe('seats (CR 101.4, 800.4): the player is the one whose turn it is, whichever opponent that is', () => {
  test('on the turn of the third seat the card enters under that seat, goaded by seat 0, and may attack seat 1 only', () => {
    const g = scenario({ seats: 3 })
      .define(bullies)
      .seat(0)
      .battlefield(BULLIES)
      .graveyard(BEARS)
      .library('Island', 'Island', 'Island')
      .seat(1)
      .library('Island', 'Island', 'Island')
      .seat(2)
      .library('Island', 'Island', 'Island')
      .at('precombatMain', { active: 2, priority: 0 })
      .build();
    g.act(0).activate(BULLIES, { targets: [{ player: 2 }, BEARS] });
    g.passAll();
    const id = g.id({ name: BEARS, zone: 'battlefield' });
    expect(controllerOf(g.state, g.object(id))).toBe(2);
    g.advanceTo('declareAttackers', { attack: false });
    expect(attackCandidates(g.state, 2).find((c) => c.attacker === id)?.targets).toEqual([
      { kind: 'player', seat: 1 },
    ]);
  });
});
