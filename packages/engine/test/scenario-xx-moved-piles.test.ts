// "Exile up to five target creature cards from graveyards. An opponent separates those cards into two piles. Put all cards from the pile of your choice onto the battlefield under your
// control and the rest into their owners' graveyards." (the effect `separateMovedPiles`; Boneyard Parley of the Merciless Rage deck, issue 203).
// Pins: CR 700.3 (piles: each card in exactly one pile, a pile may hold no card, the cards stay where they are while they are sorted, 700.3a, 700.3c, 700.3d), CR 608.2d (the controller
// chooses which opponent in a game of more than two players, and which pile), CR 110.2a (the creatures enter under the control of the player who put them onto the battlefield).
// The card is SYNTHETIC (src/cards/fixtures/synthetic-piles.ts); the real card is read in packages/cards/test.
import { describe, expect, test } from 'vitest';
import { stateHash, syntheticCard, validateCard, type Zone } from '../src/index';
import { controllerOf } from '../src/rules/control';
import { createDriver, type ScenarioGame, scenario } from '../src/testing/index';
import { findObjects } from '../src/testing/refs';
import { chooseCardsDecision, chooseOptionDecision } from './pending-helpers';

const PARLEY = 'SYNTHETIC Pile Parley';
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const ANGEL = 'Serra Angel';

/** Seat 0 casts the card with seven Swamps; the graveyards hold creatures of both seats (and an instant that is not a target). */
function game(options: { seats?: number } = {}): ScenarioGame {
  const b = scenario({ seats: options.seats ?? 2 })
    .seat(0)
    .hand(PARLEY)
    .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
    .graveyard(BEARS, 'Lightning Bolt')
    .seat(1)
    .graveyard(SPIDER, ANGEL);
  if ((options.seats ?? 2) > 2) b.seat(2).graveyard('Sol Ring');
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
}

/** Casts it at the creature cards of the graveyards and resolves it to its first question (the seats are everybody passing priority). */
function cast(
  g: ScenarioGame,
  targets: readonly (string | { name: string; seat: number })[],
): void {
  g.act(0).cast(PARLEY, {
    pay: true,
    targets: targets.map((t) => (typeof t === 'string' ? { name: t, seat: 0 } : t)),
  });
  g.passAll();
}
const SCOUR = 'SYNTHETIC Die Scour'; // seat 1's answer: "Exile target card from a graveyard."

/** The same, with seat 1 holding a Scour and a Plains to answer with. */
function responseGame(): ScenarioGame {
  return scenario()
    .seat(0)
    .hand(PARLEY)
    .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
    .graveyard(BEARS)
    .seat(1)
    .hand(SCOUR)
    .battlefield('Plains')
    .graveyard(SPIDER)
    .at('precombatMain', { active: 0, turn: 1 })
    .build();
}
const BEARS_T = { name: BEARS, seat: 0 };
const SPIDER_T = { name: SPIDER, seat: 1 };
const ANGEL_T = { name: ANGEL, seat: 1 };

/** The objects of that name in a zone. */
function inZone(g: ScenarioGame, name: string, zone: Zone) {
  return findObjects(g.state, { name, zone });
}

describe('the card is valid', () => {
  test('validateCard is clean, and the cards separated must be what an earlier effect moved', () => {
    expect(validateCard(syntheticCard(PARLEY))).toEqual([]);
    const card = syntheticCard(PARLEY);
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    const withEffect = (effect: object) =>
      ({ ...card, faces: [{ ...face, spell: { ...face.spell, effect } }] }) as never;
    // Nothing before it moved anything: the reference means nothing.
    expect(
      validateCard(withEffect({ kind: 'separateMovedPiles', objects: { kind: 'moved' } })).length,
    ).toBeGreaterThan(0);
    expect(
      validateCard(
        withEffect({
          kind: 'sequence',
          effects: [
            { kind: 'exile', objects: { kind: 'target', id: 't1' } },
            { kind: 'separateMovedPiles', objects: { kind: 'target', id: 't1' } },
          ],
        }),
      ).length,
    ).toBeGreaterThan(0);
  });
});

describe('the cards are exiled, then an opponent separates them (CR 700.3)', () => {
  test('the cards of two graveyards are exiled, public, and the opponent is asked for pile 1 among them', () => {
    const g = game();
    cast(g, [BEARS_T, SPIDER_T, ANGEL_T]);
    const d = chooseCardsDecision(g);
    expect(d.seat).toBe(1);
    expect(d.purpose).toBe('separate');
    expect(d.zone).toBe('exile');
    expect(d.min).toBe(0);
    expect(d.max).toBe(3);
    expect(d.reveal).toBe(true);
    // The three cards are in exile while they are sorted (CR 700.3c), none in a graveyard, and the Lightning Bolt was not a target.
    for (const name of [BEARS, SPIDER, ANGEL]) g.expect.zone(name, 'exile', { count: 1 });
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 0 });
    expect(d.legal.map((id) => g.view(1).exile.find((o) => o.id === id)?.name)).toEqual([
      BEARS,
      SPIDER,
      ANGEL,
    ]);
    // Everybody sees the cards: the separator reads them in `pendingCards`, the controller is told who is choosing.
    expect(g.view(1).pendingCards?.map((o) => o.name)).toEqual([BEARS, SPIDER, ANGEL]);
    expect(g.view(0).pendingCards).toBeUndefined();
    expect(g.view(0).waitingOn).toEqual({ seat: 1, purpose: 'separate', sourceName: PARLEY });
    g.expect.invariants();
  });

  test('the controller cannot separate; the answer is distinct cards of those exiled', () => {
    const g = game();
    cast(g, [BEARS_T, SPIDER_T]);
    const [first] = chooseCardsDecision(g).legal;
    if (first === undefined) throw new Error('no card');
    expect(g.act(0).try.action({ kind: 'chooseCards', objects: [first] }).ok).toBe(false);
    expect(g.act(1).try.action({ kind: 'chooseCards', objects: [first, first] }).ok).toBe(false);
    g.expect.pending('chooseCards', 1);
  });

  test("the pile of the controller's choice enters under their control, and the rest go to their owners' graveyards", () => {
    const g = game();
    cast(g, [BEARS_T, SPIDER_T, ANGEL_T]);
    const [bears, spider] = chooseCardsDecision(g).legal;
    if (bears === undefined || spider === undefined) throw new Error('no cards');
    g.act(1).chooseCards(bears, spider);
    const q = chooseOptionDecision(g);
    expect(q.seat).toBe(0);
    expect(q.purpose).toBe('pile');
    expect(q.options).toEqual(['pile1', 'pile2']);
    expect(q.piles).toMatchObject({
      first: [bears, spider],
      chosenTo: 'battlefield',
      otherTo: 'graveyard',
      separator: 1,
      receiver: 0,
      zone: 'exile',
    });
    expect(q.piles?.second).toHaveLength(1);
    g.act(0).chooseOption('pile1');
    // Grizzly Bears (owned by seat 0) and Giant Spider (owned by seat 1) are controlled by seat 0; Serra Angel goes to the graveyard of its owner.
    g.expect.zone(BEARS, 'battlefield', { count: 1 });
    g.expect.zone(SPIDER, 'battlefield', { count: 1 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 1, count: 1 });
    g.expect.noObject(ANGEL, { zone: 'exile' });
    for (const name of [BEARS, SPIDER]) {
      const [obj] = inZone(g, name, 'battlefield');
      if (obj === undefined) throw new Error(`${name} did not enter`);
      expect(controllerOf(g.state, obj)).toBe(0);
    }
    expect(inZone(g, SPIDER, 'battlefield')[0]?.owner).toBe(1);
    g.expect.invariants();
  });

  test('pile 2 chosen: the cards of pile 1 go to the graveyards of their owners, one to each when they come from two graveyards', () => {
    const g = game();
    cast(g, [BEARS_T, SPIDER_T, ANGEL_T]);
    const [bears, spider] = chooseCardsDecision(g).legal;
    if (bears === undefined || spider === undefined) throw new Error('no cards');
    g.act(1).chooseCards(bears, spider);
    g.act(0).chooseOption('pile2');
    g.expect.zone(ANGEL, 'battlefield', { count: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0, count: 1 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 1, count: 1 });
    g.expect.noObject(BEARS, { zone: 'battlefield' });
    g.expect.invariants();
  });

  test('the cards are public and the pile choice is made with the piles in view', () => {
    const g = game();
    cast(g, [BEARS_T, SPIDER_T, ANGEL_T]);
    const [bears] = chooseCardsDecision(g).legal;
    if (bears === undefined) throw new Error('no card');
    g.act(1).chooseCards(bears);
    expect(
      g
        .view(0)
        .pendingCards?.map((o) => o.name)
        .sort(),
    ).toEqual([SPIDER, BEARS, ANGEL]);
    const piles = g.eventsSince(0).find((e) => e.kind === 'pilesSeparated');
    expect(piles).toMatchObject({ kind: 'pilesSeparated', seat: 1, exiled: true });
    expect(piles?.kind === 'pilesSeparated' ? piles.first : []).toEqual([BEARS]);
    expect(piles?.kind === 'pilesSeparated' ? [...piles.second].sort() : []).toEqual([
      SPIDER,
      ANGEL,
    ]);
  });
});

describe('a pile may be empty (CR 700.3d)', () => {
  test('pile 1 empty: the controller still chooses, and choosing the empty pile puts every card into a graveyard', () => {
    const g = game();
    cast(g, [BEARS_T, SPIDER_T]);
    g.act(1).chooseCards();
    const q = chooseOptionDecision(g);
    expect(q.piles?.first).toEqual([]);
    expect(q.piles?.second).toHaveLength(2);
    g.act(0).chooseOption('pile1');
    g.expect.zone(BEARS, 'graveyard', { seat: 0, count: 1 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 1, count: 1 });
    expect(Object.values(g.state.objects).filter((o) => o.zone === 'battlefield')).toHaveLength(7);
  });

  test('pile 1 empty and the other chosen: every card enters', () => {
    const g = game();
    cast(g, [BEARS_T, SPIDER_T]);
    g.act(1).chooseCards();
    g.act(0).chooseOption('pile2');
    g.expect.zone(BEARS, 'battlefield', { count: 1 });
    g.expect.zone(SPIDER, 'battlefield', { count: 1 });
    g.expect.noObject(BEARS, { zone: 'graveyard' });
  });

  test('every card in pile 1: choosing pile 2 (empty) sends every card to a graveyard', () => {
    const g = game();
    cast(g, [BEARS_T, SPIDER_T]);
    const { legal } = chooseCardsDecision(g);
    g.act(1).chooseCards(...legal);
    g.act(0).chooseOption('pile2');
    g.expect.zone(BEARS, 'graveyard', { seat: 0, count: 1 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 1, count: 1 });
  });

  test('one card is sorted whole, without asking the opponent, and the controller still chooses', () => {
    const g = game();
    cast(g, [SPIDER_T]);
    const q = chooseOptionDecision(g);
    expect(q.seat).toBe(0);
    expect(q.piles?.first).toHaveLength(1);
    expect(q.piles?.second).toEqual([]);
    g.act(0).chooseOption('pile1');
    g.expect.zone(SPIDER, 'battlefield', { count: 1 });
  });

  test('no target: nothing is exiled and nothing is asked', () => {
    const g = game();
    g.act(0).cast(PARLEY, { pay: true, targets: [] });
    g.passAll();
    g.expect.pending('priority' as never);
    g.expect.zone(PARLEY, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
  });

  test('a target that is gone when it resolves is left out: the others are sorted (CR 608.2b)', () => {
    const g = responseGame();
    g.act(0).cast(PARLEY, { pay: true, targets: [BEARS_T, SPIDER_T] });
    g.act(0).pass();
    g.act(1).cast(SCOUR, { pay: true, targets: [SPIDER_T] });
    g.passAll();
    // The scour resolved first and exiled the Spider (a card in exile that is not one of the cards this spell exiled); the Parley exiles the Bears and sorts only it.
    const d = chooseOptionDecision(g);
    expect(d.purpose).toBe('pile');
    expect(d.piles?.first).toHaveLength(1);
    expect(d.piles?.second).toEqual([]);
    g.act(0).chooseOption('pile1');
    g.expect.zone(BEARS, 'battlefield', { count: 1 });
    g.expect.zone(SPIDER, 'exile', { count: 1 });
  });

  test('every target gone: the spell does not resolve and nothing is asked (CR 608.2b)', () => {
    const g = responseGame();
    g.act(0).cast(PARLEY, { pay: true, targets: [SPIDER_T] });
    g.act(0).pass();
    g.act(1).cast(SCOUR, { pay: true, targets: [SPIDER_T] });
    g.passAll();
    g.expect.pending('priority' as never);
    g.expect.zone(PARLEY, 'graveyard', { seat: 0 });
    g.expect.zone(SPIDER, 'exile', { count: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });
});

describe('with more than two players the controller chooses which opponent separates (CR 608.2d, 801.5b)', () => {
  /** Resolves the spell by letting every player pass in turn. */
  function resolve(g: ScenarioGame): void {
    for (
      let i = 0;
      i < 9 && g.state.pending?.kind === 'priority' && g.state.stack.length > 0;
      i++
    ) {
      const holder = g.state.turn.prioritySeat;
      if (holder === null) break;
      g.act(holder).pass();
    }
  }

  test('three seats: the controller is asked which opponent, and the one chosen separates', () => {
    const g = game({ seats: 3 });
    g.act(0).cast(PARLEY, { pay: true, targets: [BEARS_T, SPIDER_T, ANGEL_T] });
    resolve(g);
    const q = chooseOptionDecision(g);
    expect(q.purpose).toBe('chooseOpponent');
    expect(q.seat).toBe(0);
    expect(q.options).toEqual(['seat:1', 'seat:2']);
    g.act(0).chooseOption('seat:2');
    const d = chooseCardsDecision(g);
    expect(d.purpose).toBe('separate');
    expect(d.seat).toBe(2);
    expect(d.zone).toBe('exile');
    expect(d.legal).toHaveLength(3);
    // Everyone sees what is in exile (the opponents are not asked and may watch), and the controller, not the separator, chooses the pile.
    g.act(2).chooseCards(...d.legal.slice(0, 1));
    const p = chooseOptionDecision(g);
    expect(p.seat).toBe(0);
    expect(p.piles).toMatchObject({ separator: 2, receiver: 0, chosenTo: 'battlefield' });
    g.act(0).chooseOption('pile2');
    g.expect.zone(SPIDER, 'battlefield', { count: 1 });
    g.expect.zone(ANGEL, 'battlefield', { count: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0, count: 1 });
  });

  test('cards of three graveyards go back to the graveyard of each owner', () => {
    const g = game({ seats: 3 });
    g.act(0).cast(PARLEY, { pay: true, targets: [BEARS_T, SPIDER_T, ANGEL_T] });
    resolve(g);
    g.act(0).chooseOption('seat:1');
    g.act(1).chooseCards();
    g.act(0).chooseOption('pile1');
    g.expect.zone(BEARS, 'graveyard', { seat: 0, count: 1 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 1, count: 1 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 1, count: 1 });
    g.expect.invariants();
  });

  test('the only opponent left is not asked', () => {
    const g = game({ seats: 3 });
    g.act(0).cast(PARLEY, { pay: true, targets: [BEARS_T, SPIDER_T] });
    const lost = {
      ...g.state,
      seats: g.state.seats.map((s) => (s.id === 1 ? { ...s, hasLost: true } : s)),
    };
    const h = createDriver(lost, { checkInvariants: false, labels: new Map() });
    resolve(h);
    const d = chooseCardsDecision(h);
    expect(d.seat).toBe(2);
  });
});

describe('replay and determinism', () => {
  const play = () => {
    const g = game();
    cast(g, [BEARS_T, SPIDER_T, ANGEL_T]);
    const [a, , c] = chooseCardsDecision(g).legal;
    if (a === undefined || c === undefined) throw new Error('no cards');
    g.act(1).chooseCards(a, c);
    g.act(0).chooseOption('pile1');
    return g;
  };

  test('the same answers give the same state', () => {
    expect(stateHash(play().state)).toBe(stateHash(play().state));
  });

  test('every state of the sequence satisfies the invariants', () => {
    const g = game();
    cast(g, [BEARS_T, SPIDER_T, ANGEL_T]);
    g.expect.invariants();
    g.act(1).chooseCards();
    g.expect.invariants();
    g.act(0).chooseOption('pile2');
    g.expect.invariants();
  });
});
