// Issue 1130 (Obeka deck): Braids, Conjurer Adept and Alexios, Deimos of Kosmos, read from their real Oracle text and run by the engine. Both say "At the beginning of each
// player's upkeep, that player ...": "that player" is the active player of the upkeep, whoever controls the permanent (CR 603.2b, 102.1).
// Pins: CR 110.2a (a card put onto the battlefield enters under the control of the player who puts it), CR 305.1 (putting a land onto the battlefield is not playing it),
// CR 613.1b and 611.2a (a control-changing effect with no duration), CR 302.6 and 702.10 (haste), CR 508.1a and 508.1d (attack restrictions and requirements), CR 701.21a
// and 101.2 (a permanent that can't be sacrificed), CR 800.4a (a player who leaves the game).
// The rulings of Scryfall are in the comments of the tests they decide.
import { type GameState, getView, type ObjectId } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const BRAIDS = real('Braids, Conjurer Adept'); // 2/2
const BEARS = 'Grizzly Bears'; // 2/2
const RING = 'Sol Ring';
const BOLT = 'Lightning Bolt';

const nameOf = (state: GameState, id: ObjectId): string => {
  const card = state.objects[id]?.card;
  const instance = card === null || card === undefined ? undefined : state.cards[card];
  return instance === undefined ? '?' : (state.definitions[instance.definition]?.name ?? '?');
};

describe('Braids, Conjurer Adept', () => {
  const table = () =>
    scenario({ seats: 3 })
      .define(BRAIDS)
      .seat(0)
      .library('Plains', { count: 8 })
      .battlefield(BRAIDS.name)
      .hand(BEARS)
      .seat(1)
      .library('Island', { count: 8 })
      .hand(BEARS, RING, 'Forest', BOLT)
      .seat(2)
      .library('Swamp', { count: 8 })
      .hand(BEARS)
      .at('precombatMain', { active: 0 })
      .build();
  const controlled = (g: ReturnType<typeof table>, seat: number, name: string) =>
    getView(g.state, 0).battlefield.filter((o) => o.controller === seat && o.name === name);

  test("at another player's upkeep that player, not Braids's controller, puts a creature card from their hand (CR 603.2b, 110.2a)", () => {
    const g = table();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.step('upkeep', { active: 1 });
    g.passAll();
    g.expect.pending('chooseCards', 1);
    g.act(1).chooseCards(BEARS);
    g.passAll();
    expect(controlled(g, 1, BEARS)).toHaveLength(1);
    expect(controlled(g, 0, BEARS)).toHaveLength(0);
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('an artifact card is one of the choices, an instant card is not (CR 205.2a)', () => {
    const g = table();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseCards');
    if (d?.kind === 'chooseCards') {
      const names = d.legal.map((id) => nameOf(g.state, id));
      expect(new Set(names)).toEqual(new Set([BEARS, RING, 'Forest']));
    }
    g.act(1).chooseCards(RING);
    g.passAll();
    expect(controlled(g, 1, RING)).toHaveLength(1);
  });

  test('a land put this way is not a land played: the player can still play a land this turn (ruling 2020-08-07, CR 305.1)', () => {
    const g = table();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.act(1).chooseCards('Forest');
    g.passAll();
    expect(controlled(g, 1, 'Forest')).toHaveLength(1);
    g.advanceTo('precombatMain');
    // Seat 1 drew an Island in its draw step: it can still play a land.
    g.act(1).playLand('Island');
    expect(controlled(g, 1, 'Island')).toHaveLength(1);
  });

  test('the player may put nothing', () => {
    const g = table();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.act(1).chooseCards();
    g.expect.handSize(1, 4);
    g.passAll();
    expect(controlled(g, 1, BEARS)).toHaveLength(0);
  });

  test("it triggers at its own controller's upkeep too, and at each player's in turn", () => {
    const g = table();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.act(1).chooseCards();
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.step('upkeep', { active: 2 });
    g.passAll();
    g.act(2).chooseCards(BEARS);
    g.passAll();
    expect(controlled(g, 2, BEARS)).toHaveLength(1);
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.step('upkeep', { active: 0 });
    g.passAll();
    g.act(0).chooseCards(BEARS);
    g.passAll();
    expect(controlled(g, 0, BEARS)).toHaveLength(1);
    g.expect.invariants();
  });
});

describe('Alexios, Deimos of Kosmos', () => {
  const ALEXIOS = real('Alexios, Deimos of Kosmos'); // 4/4, trample
  const RITES = real('Village Rites');
  const table = (seats = 3) => {
    let b = scenario({ seats })
      .define(ALEXIOS)
      .define(RITES)
      .seat(0)
      .library('Mountain', { count: 8 })
      .battlefield(ALEXIOS.name)
      .battlefield('Swamp')
      .hand(RITES.name)
      .seat(1)
      .library('Island', { count: 8 })
      .battlefield('Swamp')
      .hand(RITES.name);
    for (let s = 2; s < seats; s += 1) b = b.seat(s).library('Forest', { count: 8 });
    return b.at('precombatMain', { active: 0 }).build();
  };
  const alexios = (g: ReturnType<typeof table>) =>
    getView(g.state, 0).battlefield.find((o) => o.name === ALEXIOS.name);

  test('at the upkeep of each player, that player gains control of it, untaps it, puts a +1/+1 counter on it, and it gains haste (CR 613.1b, 611.2a)', () => {
    const g = table();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.step('upkeep', { active: 1 });
    g.passAll();
    expect(alexios(g)?.controller).toBe(1);
    expect(alexios(g)?.owner).toBe(0);
    g.expect.tapped(ALEXIOS.name, false);
    g.expect.counters(ALEXIOS.name, { '+1/+1': 1 });
    g.expect.pt(ALEXIOS.name, 5, 5);
    g.expect.derived(ALEXIOS.name, { keywords: ['trample', 'haste'] });
    g.expect.invariants();
  });

  test('the new controller must attack with it, though it came under their control this turn, and cannot attack its owner (CR 508.1d, 302.6, 508.1a)', () => {
    const g = table();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.canAttack(ALEXIOS.name, true);
    g.expect.illegal(1, { declareAttackers: [] });
    g.expect.illegal(1, { declareAttackers: [{ attacker: ALEXIOS.name, target: { player: 0 } }] });
    g.expect.legal(1, { declareAttackers: [{ attacker: ALEXIOS.name, target: { player: 2 } }] });
  });

  test('haste lasts until end of turn only; the control change lasts (ruling 2024-07-05)', () => {
    const g = table();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack(ALEXIOS.name, { player: 2 });
    g.advanceTo('end');
    g.expect.derived(ALEXIOS.name, { keywords: ['trample', 'haste'] });
    // Seat 2's upkeep, before the trigger resolves: the haste is gone, seat 1 still controls it.
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.step('upkeep', { active: 2 });
    g.expect.derived(ALEXIOS.name, { keywords: ['trample'] });
    expect(alexios(g)?.controller).toBe(1);
    // It changes hands again and gets another counter.
    g.passAll();
    expect(alexios(g)?.controller).toBe(2);
    g.expect.counters(ALEXIOS.name, { '+1/+1': 2 });
  });

  test('with two players, its controller who is not its owner has no player it may attack, so it does not attack (ruling 2024-07-05)', () => {
    const g = table(2);
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    expect(alexios(g)?.controller).toBe(1);
    // No attack is declared: the walk to the next main phase needs no declaration, and its owner is dealt no damage.
    g.advanceTo('postcombatMain', { attack: false });
    g.expect.tapped(ALEXIOS.name, false);
    g.expect.life(0, 40);
  });

  test("it can't be sacrificed, even to pay a cost (CR 701.21a, 101.2; ruling 2024-07-05)", () => {
    const g = table();
    // Seat 0 controls no other creature: Village Rites cannot be cast.
    g.expect.illegal(0, { cast: RITES.name });
  });

  test('when its controller leaves the game, it returns to the player who controlled it before (CR 800.4a; ruling 2024-07-05)', () => {
    const g = table();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    expect(alexios(g)?.controller).toBe(1);
    while (g.deciding !== 1) g.pass();
    g.act(1).concede();
    expect(alexios(g)?.controller).toBe(0);
    g.expect.invariants();
  });
});
