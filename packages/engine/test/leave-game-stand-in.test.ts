// CR 800.4g (Leaving the game, a choice of a player who has left): when a spell or ability that is resolving needs a player who has left the game to make a choice that is not
// about a cost, its controller picks another player to make that choice, another opponent when the player who left was an opponent, if one is left. Pins, with three to five seats:
// - an opponent who concedes while separating piles, picking a pile or choosing a card that is not theirs: the controller is asked which opponent still in the game makes the
//   choice instead (a `chooseOption` decision of purpose `standIn`), and that player answers it for the one who left (`onBehalfOf`); the resolution goes on from where it was,
//   it does not start again;
// - one opponent left: nothing is asked, that opponent makes the choice;
// - "each player may choose" and a vote (CR 701.38a): the choice of the player who left is made by the stand-in, then the others choose as before;
// - a stand-in who leaves too: the controller is asked again, among the opponents still in the game;
// - a choice about what the player who left owned (their clash card, their creatures to separate, their hand, their creatures to sacrifice) has nothing left to choose
//   from and is skipped, and so is "each opponent may [do something]", which they would do themselves: nobody is asked for them.
// The cards are SYNTHETIC ones of `src/cards/fixtures/`, or SYNTHETIC ones defined here.
import { describe, expect, test } from 'vitest';
import type { Action, PendingDecision } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const READING = 'SYNTHETIC Pile Reading'; // reveal five, an opponent separates, you choose a pile for your hand
const OFFERING = 'SYNTHETIC Pile Offering'; // you separate four, an opponent chooses the pile for your hand
const PERFORMANCE = 'SYNTHETIC Pile Performance'; // two exiled piles, an opponent chooses one
const COIN = 'SYNTHETIC Split Coin'; // an opponent chooses one of two cards exiled from your graveyard
const PURIFIER = 'SYNTHETIC Round Purifier'; // each player may choose an artifact you don't control; destroy them
const COUNCIL = 'SYNTHETIC Council of Roads'; // each player votes
const FILLER = Array.from({ length: 10 }, () => 'Island');
const TOP = ['Grizzly Bears', 'Giant Spider', 'Serra Angel', 'Lightning Bolt', 'Sol Ring'];

const sorcery = (name: string, oracleText: string, effect: object) =>
  singleFaceCard({
    name,
    manaCost: ['B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText,
    spell: { effect: effect as never },
  });
const EACH_OPPONENT = { kind: 'eachOpponent' } as const;
const A_CREATURE = { kind: 'choose', filter: { types: ['creature'] } } as const;
/** SYNTHETIC */
const DISCARD = sorcery('SYNTHETIC Stand-in Discard', 'Each opponent discards a card.', {
  kind: 'discard',
  player: EACH_OPPONENT,
  count: 1,
});
/** SYNTHETIC */
const SACRIFICE = sorcery('SYNTHETIC Stand-in Edict', 'Each opponent sacrifices a creature.', {
  kind: 'sacrifice',
  player: EACH_OPPONENT,
  objects: A_CREATURE,
});
/** SYNTHETIC */
const MAY = sorcery(
  'SYNTHETIC Stand-in Offer',
  'Each opponent may sacrifice a creature. Each opponent who doesn’t loses 3 life.',
  {
    kind: 'playersMay',
    players: EACH_OPPONENT,
    runsAs: 'chooser',
    effect: { kind: 'sacrifice', objects: A_CREATURE },
    otherwise: { kind: 'loseLife', player: { kind: 'declinedPlayer' }, amount: 3 },
  },
);

/** SYNTHETIC: "Clash with an opponent. If you win, draw a card." */
const CLASH = singleFaceCard({
  name: 'SYNTHETIC Clash Lesson',
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Clash with an opponent. If you win, draw a card.',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'clash' },
        {
          kind: 'conditional',
          condition: { kind: 'clashWon' },
          effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
        },
      ],
    },
  },
});

/** SYNTHETIC: "Each opponent separates the creatures they control into two piles. For each opponent, you choose one of their piles. Each opponent sacrifices the creatures in their chosen pile." */
const EXAMPLE = singleFaceCard({
  name: 'SYNTHETIC Stand-in Example',
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText:
    'Each opponent separates the creatures they control into two piles. For each opponent, you choose one of their piles. Each opponent sacrifices the creatures in their chosen pile.',
  spell: { effect: { kind: 'opponentsSacrificePile' } },
});

function pendingOf<K extends PendingDecision['kind']>(
  g: ScenarioGame,
  kind: K,
): Extract<PendingDecision, { kind: K }> {
  const d = g.state.pending;
  if (d?.kind !== kind) throw new Error(`expected ${kind}, got ${d?.kind}`);
  return d as Extract<PendingDecision, { kind: K }>;
}

/** The controller's question "who makes the choice of the player who left" (CR 800.4g). */
function standInQuestion(g: ScenarioGame) {
  const d = pendingOf(g, 'chooseOption');
  if (d.purpose !== 'standIn') throw new Error(`expected the stand-in question, got ${d.purpose}`);
  return d;
}

/** Seat 0 holds `hand` with mana for it; its library is `library` on top of Plains; the other seats have a small library. */
function table(seats: number, hand: string, library: readonly string[] = TOP) {
  const b = scenario({ seats }).seat(0).hand(hand).pool('UUUUUUBB');
  for (const name of library) b.library(name);
  b.library('Plains', 'Plains', 'Plains');
  for (let seat = 1; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 1 });
}

/** Answers with any action, failing the test when the engine refuses it. */
function answer(g: ScenarioGame, seat: number, action: Action): void {
  const out = g.act(seat).try.action(action);
  if (!out.ok) throw new Error(out.error);
}

const castAndResolve = (g: ScenarioGame, name: string) => {
  g.act(0).cast(name, { pay: true });
  g.passAll();
};

const revealsOf = (g: ScenarioGame, from: number) =>
  g.eventsSince(from).filter((e) => e.kind === 'cardsRevealed');

describe('an opponent leaves while separating piles (Fact or Fiction)', () => {
  test('four seats: the controller chooses another opponent, who separates for the one who left; the spell does not start again', () => {
    const g = table(4, READING).build();
    castAndResolve(g, READING);
    g.act(0).chooseOption('seat:1');
    g.expect.pending('chooseCards', 1);
    const mark = g.events.length;
    g.act(1).concede();

    const q = standInQuestion(g);
    expect(q.seat).toBe(0);
    expect(q.options).toEqual(['seat:2', 'seat:3']);
    expect(q.standInFor).toBe(1);
    // The spell goes on from where it was: nothing is revealed again and the "which opponent" question is not asked again.
    expect(revealsOf(g, mark)).toEqual([]);

    g.act(0).chooseOption('seat:3');
    const separate = pendingOf(g, 'chooseCards');
    expect(separate.seat).toBe(3);
    expect(separate.onBehalfOf).toBe(1);
    expect(separate.purpose).toBe('separate');
    expect(separate.legal).toHaveLength(5);
    // The stand-in sees the cards they separate; the controller is told who is choosing.
    expect(g.view(3).pendingCards?.map((o) => o.name)).toEqual(TOP);
    expect(g.view(0).waitingOn?.seat).toBe(3);
    expect(() => g.act(2).chooseCards({ name: 'Grizzly Bears', seat: 0 })).toThrow();

    const [first, second] = separate.legal;
    if (first === undefined || second === undefined) throw new Error('no cards');
    answer(g, 3, { kind: 'chooseCards', objects: [first, second] });
    const pile = pendingOf(g, 'chooseOption');
    expect(pile.purpose).toBe('pile');
    expect(pile.seat).toBe(0);
    expect(pile.piles?.first).toEqual([first, second]);
    g.act(0).chooseOption('pile1');
    g.expect.handSize(0, 2);
    expect(g.state.stack).toEqual([]);
    expect(revealsOf(g, mark)).toEqual([]);
    expect(
      g.eventsSince(mark).some((e) => e.kind === 'standInChosen' && e.seat === 0 && e.by === 3),
    ).toBe(true);
    g.expect.invariants();
  });

  test('three seats: one opponent is left, so nobody is asked and that opponent separates', () => {
    const g = table(3, READING).build();
    castAndResolve(g, READING);
    g.act(0).chooseOption('seat:2');
    g.expect.pending('chooseCards', 2);
    g.act(2).concede();
    const separate = pendingOf(g, 'chooseCards');
    expect(separate.seat).toBe(1);
    expect(separate.onBehalfOf).toBe(2);
    answer(g, 1, { kind: 'chooseCards', objects: [] });
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('pile2');
    g.expect.handSize(0, 5);
    g.expect.invariants();
  });

  test('the stand-in leaves too: the controller is asked again, and with one opponent left that one separates', () => {
    const g = table(4, READING).build();
    castAndResolve(g, READING);
    g.act(0).chooseOption('seat:1');
    g.act(1).concede();
    g.act(0).chooseOption('seat:2');
    expect(pendingOf(g, 'chooseCards').seat).toBe(2);
    g.act(2).concede();
    const separate = pendingOf(g, 'chooseCards');
    expect(separate.seat).toBe(3);
    expect(separate.onBehalfOf).toBe(1);
    answer(g, 3, { kind: 'chooseCards', objects: separate.legal.slice(0, 1) });
    g.act(0).chooseOption('pile2');
    g.expect.handSize(0, 4);
    g.expect.invariants();
  });

  test('five seats: an answer that is not an opponent still in the game is refused', () => {
    const g = table(5, READING).build();
    castAndResolve(g, READING);
    g.act(0).chooseOption('seat:2');
    g.act(2).concede();
    expect(standInQuestion(g).options).toEqual(['seat:1', 'seat:3', 'seat:4']);
    for (const option of ['seat:0', 'seat:2', 'seat:5', 'nope']) {
      expect(() => g.act(0).chooseOption(option)).toThrow();
    }
    expect(() => g.act(1).chooseOption('seat:1')).toThrow();
    g.act(0).chooseOption('seat:4');
    expect(pendingOf(g, 'chooseCards').seat).toBe(4);
  });
});

describe('an opponent leaves while choosing a pile', () => {
  test('the stand-in chooses which of the controller’s piles goes to the controller’s hand', () => {
    const g = table(4, OFFERING).build();
    castAndResolve(g, OFFERING);
    g.act(0).chooseOption('seat:2');
    const separate = pendingOf(g, 'chooseCards');
    expect(separate.seat).toBe(0);
    answer(g, 0, { kind: 'chooseCards', objects: separate.legal.slice(0, 1) });
    g.expect.pending('chooseOption', 2);
    g.act(2).concede();
    expect(standInQuestion(g).options).toEqual(['seat:1', 'seat:3']);
    g.act(0).chooseOption('seat:1');
    const pile = pendingOf(g, 'chooseOption');
    expect(pile.purpose).toBe('pile');
    expect(pile.seat).toBe(1);
    expect(pile.onBehalfOf).toBe(2);
    g.act(1).chooseOption('pile1');
    g.expect.handSize(0, 1);
    expect(g.state.stack).toEqual([]);
    g.expect.invariants();
  });

  test('two exiled piles: the stand-in picks the pile', () => {
    const g = table(4, PERFORMANCE, [
      'Grizzly Bears',
      'Giant Spider',
      ...Array.from({ length: 8 }, () => 'Island'),
    ]).build();
    castAndResolve(g, PERFORMANCE);
    g.act(0).chooseOption('seat:3');
    g.expect.pending('chooseOption', 3);
    g.act(3).concede();
    g.act(0).chooseOption('seat:2');
    const pile = pendingOf(g, 'chooseOption');
    expect(pile.purpose).toBe('pile');
    expect(pile.seat).toBe(2);
    expect(pile.onBehalfOf).toBe(3);
    g.act(2).chooseOption('pile1');
    expect(g.state.stack).toEqual([]);
    g.expect.invariants();
  });
});

describe('an opponent leaves while choosing a card that is not theirs (Split Coin)', () => {
  test('the stand-in chooses which of the exiled cards goes to the bottom of the library', () => {
    const g = scenario({ seats: 4 })
      .seat(0)
      .battlefield(COIN, 'Plains', 'Plains', 'Plains')
      .graveyard('Grizzly Bears', 'Giant Spider')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).activate(COIN, { pay: true });
    g.passAll();
    g.act(0).chooseOption('seat:1');
    const asked = pendingOf(g, 'chooseCards');
    expect(asked.seat).toBe(1);
    g.act(1).concede();
    g.act(0).chooseOption('seat:3');
    const card = pendingOf(g, 'chooseCards');
    expect(card.seat).toBe(3);
    expect(card.onBehalfOf).toBe(1);
    expect(card.legal).toEqual(asked.legal);
    const [bottom, other] = card.legal;
    if (bottom === undefined || other === undefined) throw new Error('no card');
    const cardOf = (id: string | undefined) =>
      id === undefined ? undefined : g.state.objects[id as keyof typeof g.state.objects]?.card;
    const bottomCard = cardOf(bottom);
    const otherCard = cardOf(other);
    answer(g, 3, { kind: 'chooseCards', objects: [bottom] });
    expect(cardOf(g.state.seats[0]?.library.at(-1))).toBe(bottomCard);
    expect(g.state.battlefield.some((id) => cardOf(id) === otherCard)).toBe(true);
    g.expect.invariants();
  });
});

describe('"each player may choose" (Round Purifier): the stand-in makes the choice of the player who left', () => {
  test('the stand-in chooses for the player who left, then the other players choose as before', () => {
    const g = scenario({ seats: 4 })
      .seat(0)
      .hand(PURIFIER)
      .pool('C')
      .library(...FILLER)
      .seat(1)
      .battlefield('Sol Ring')
      .library(...FILLER)
      .seat(2)
      .battlefield('Sol Ring')
      .library(...FILLER)
      .seat(3)
      .battlefield('Sol Ring')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(PURIFIER, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents();
    g.expect.pending('choosePermanent', 1);
    g.act(1).concede();
    expect(standInQuestion(g).options).toEqual(['seat:2', 'seat:3']);
    g.act(0).chooseOption('seat:2');
    const forOne = pendingOf(g, 'choosePermanent');
    expect(forOne.seat).toBe(2);
    expect(forOne.onBehalfOf).toBe(1);
    // Seat 1's Sol Ring left the game with them; the stand-in may choose among what is left.
    g.act(2).choosePermanents({ name: 'Sol Ring', seat: 3 });
    // Then seat 2 makes their own choice, unasked for anyone else.
    const own = pendingOf(g, 'choosePermanent');
    expect(own.seat).toBe(2);
    expect(own.onBehalfOf).toBeUndefined();
    g.act(2).choosePermanents();
    g.expect.pending('choosePermanent', 3);
    g.act(3).choosePermanents();
    g.expect.zone('Sol Ring', 'graveyard', { seat: 3 });
    g.expect.zone('Sol Ring', 'battlefield', { seat: 2 });
    g.expect.invariants();
  });
});

describe('a choice about what the player who left owned is skipped', () => {
  test('clash: the opponent who leaves while deciding about their revealed card is not replaced, and the clash ends', () => {
    const g = scenario({ seats: 3 })
      .define(CLASH)
      .seat(0)
      .hand(CLASH.name)
      .pool('U')
      .library('Serra Angel', ...FILLER)
      .seat(1)
      .library('Grizzly Bears', ...FILLER)
      .seat(2)
      .library('Giant Spider', ...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    castAndResolve(g, CLASH.name);
    g.act(0).chooseOption('seat:2');
    g.act(0).decline();
    g.expect.pending('confirmOptional', 2);
    const mark = g.events.length;
    g.act(2).concede();
    // The clash ends; the controller won it (the card of the player who left still counts as revealed, CR 800.4i) and draws.
    expect(g.state.stack).toEqual([]);
    expect(revealsOf(g, mark)).toEqual([]);
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('an opponent who leaves while separating their own creatures is passed over; the next opponent separates', () => {
    const g = scenario({ seats: 4 })
      .define(EXAMPLE)
      .seat(0)
      .hand(EXAMPLE.name)
      .pool('B')
      .library(...FILLER)
      .seat(1)
      .battlefield('Grizzly Bears', 'Giant Spider')
      .library(...FILLER)
      .seat(2)
      .battlefield('Grizzly Bears', 'Serra Angel')
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    castAndResolve(g, EXAMPLE.name);
    g.expect.pending('chooseCards', 1);
    g.act(1).concede();
    const separate = pendingOf(g, 'chooseCards');
    expect(separate.seat).toBe(2);
    expect(separate.onBehalfOf).toBeUndefined();
    g.expect.invariants();
  });

  test.each([
    ['discards a card', DISCARD, 'chooseCards'],
    ['sacrifices a creature', SACRIFICE, 'choosePermanent'],
    [
      'may sacrifice a creature (the offer is about what they would do themselves)',
      MAY,
      'confirmOptional',
    ],
  ] as const)(
    'each opponent %s: the one who leaves while answering is passed over',
    (_what, card, kind) => {
      const b = scenario({ seats: 4 })
        .define(card)
        .seat(0)
        .hand(card.name)
        .pool('B')
        .library(...FILLER);
      for (let seat = 1; seat < 4; seat += 1) {
        b.seat(seat)
          .hand('Island', 'Island')
          .battlefield('Grizzly Bears', 'Giant Spider')
          .library(...FILLER);
      }
      const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
      castAndResolve(g, card.name);
      g.expect.pending(kind, 1);
      g.act(1).concede();
      const next = pendingOf(g, kind);
      expect(next.seat).toBe(2);
      expect(next.onBehalfOf).toBeUndefined();
      expect(g.state.stack).toHaveLength(1);
      g.expect.invariants();
    },
  );
});

describe('a voter leaves before voting is done (CR 701.38a)', () => {
  test('the controller chooses another opponent, who casts the vote of the player who left; then the others vote', () => {
    const b = scenario({ seats: 4 })
      .seat(0)
      .hand(COUNCIL)
      .pool('GGGGGG')
      .library(...FILLER);
    for (let seat = 1; seat < 4; seat += 1) b.seat(seat).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
    castAndResolve(g, COUNCIL);
    g.act(0).chooseOption('Redhorn Pass');
    g.expect.pending('chooseOption', 1);
    g.act(1).concede();
    expect(standInQuestion(g).options).toEqual(['seat:2', 'seat:3']);
    g.act(0).chooseOption('seat:3');
    const vote = pendingOf(g, 'chooseOption');
    expect(vote.purpose).toBe('vote');
    expect(vote.seat).toBe(3);
    expect(vote.onBehalfOf).toBe(1);
    const mark = g.events.length;
    g.act(3).chooseOption('Mines of Moria');
    expect(pendingOf(g, 'chooseOption').onBehalfOf).toBeUndefined();
    g.act(2).chooseOption('Mines of Moria');
    g.act(3).chooseOption('Redhorn Pass');
    const revealed = g.eventsSince(mark).find((e) => e.kind === 'votesRevealed');
    expect(revealed?.kind === 'votesRevealed' ? revealed.cast : []).toEqual([
      { seat: 0, option: 'Redhorn Pass' },
      { seat: 1, option: 'Mines of Moria' },
      { seat: 2, option: 'Mines of Moria' },
      { seat: 3, option: 'Redhorn Pass' },
    ]);
  });
});
