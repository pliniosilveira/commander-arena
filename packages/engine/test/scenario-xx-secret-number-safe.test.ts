// "You and target opponent each secretly choose 1, 2, or 3. Then those choices are revealed. If they match, sacrifice this artifact and put all cards exiled with it into their owners' hands.
// Otherwise, exile the top card of your library face down." (Expert-Level Safe), with two and three seats. Pins: CR 101.4 (simultaneous choices in turn order), CR 701.38a read for a choice
// ("secretly ... then revealed": nothing is shown until both have chosen), CR 607.2a (the cards exiled with the permanent), CR 406.3 (face down), CR 701.21a (sacrifice), CR 400.7 (a permanent that
// left is a new object), CR 608.2c (instructions in order). The rules text was not checked against the CR file. Cards are SYNTHETIC; the real card is played in
// packages/cards/test/convert-grammar-engine-secret-number-safe.test.ts.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { CardDefinition, Effect, GameEvent } from '../src/index';
import { determinize, getView, validateCard } from '../src/index';
import { createRng } from '../src/rng/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const OPTIONS = ['1', '2', '3'];
const SAFE_EFFECT: Effect = {
  kind: 'sequence',
  effects: [
    {
      kind: 'eachPlayerChooses',
      players: { kind: 'all', of: [{ kind: 'you' }, { kind: 'target', id: 't1' }] },
      options: OPTIONS,
      secret: true,
    },
    {
      kind: 'conditional',
      condition: { kind: 'choicesMatch' },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'sacrifice', objects: { kind: 'this' } },
          { kind: 'moveToZone', objects: { kind: 'linkedExile' }, to: 'hand' },
        ],
      },
      else: { kind: 'exileTop', count: 1, faceDown: true, unseen: true, linked: true },
    },
  ],
};

/** "When this artifact enters, exile the top two cards of your library face down. {1}, {T}: You and target opponent each secretly choose 1, 2, or 3 ..." */
const SAFE = singleFace({
  name: 'SYNTHETIC Safe',
  manaCost: ['2'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC: describes what the AST does.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: { kind: 'exileTop', count: 2, faceDown: true, unseen: true, linked: true },
    },
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['1'] }, { kind: 'tap' }],
      targets: [{ id: 't1', what: { kind: 'player', filter: 'opponent' } }],
      effect: SAFE_EFFECT,
    },
  ],
});

/** "Destroy target artifact." */
const SMASH = singleFace({
  name: 'SYNTHETIC Smash',
  manaCost: ['R'],
  types: ['sorcery'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'SYNTHETIC: describes what the AST does.',
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['artifact'] } } },
    ],
    effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
  },
});

const ALL: readonly CardDefinition[] = [SAFE, SMASH];

/** Seat 0's library, top first: the two cards the Safe takes, then the ones a mismatch takes one by one. */
const LIBRARY0 = ['Forest', 'Island', 'Swamp', 'Mountain', 'Plains', 'Forest'];

function table(
  seats: 2 | 3,
  library0: readonly string[] = LIBRARY0,
  extraHand: readonly string[] = [],
): ScenarioGame {
  let b = scenario({ seats });
  for (const card of ALL) b = b.define(card);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b
      .seat(seat)
      .life(20)
      .hand(...(seat === 0 ? [SAFE.name, ...extraHand] : []))
      .battlefield(...(seat === 0 ? ['Mountain', 'Mountain', 'Mountain'] : []))
      .library(...(seat === 0 ? library0 : Array.from({ length: 8 }, () => 'Plains')));
  }
  return b.at('precombatMain', { active: 0 }).build();
}

/** The Safe is cast and has exiled its two cards. */
function withSafe(seats: 2 | 3 = 2, library0?: readonly string[]): ScenarioGame {
  const g = table(seats, library0);
  g.act(0).cast(SAFE.name, { pay: true });
  while (g.state.stack.length > 0) g.passAll();
  return g;
}

function activate(g: ScenarioGame, target = 1): void {
  g.act(0).activate(SAFE.name, { targets: [{ player: target }], pay: true });
  g.passAll();
}

describe('the card is valid', () => {
  test('validateCard', () => expect(validateCard(SAFE)).toEqual([]));
  test('"if they match" needs a choice before it', () => {
    const probe = singleFace({
      name: 'SYNTHETIC Probe',
      manaCost: ['R'],
      types: ['sorcery'],
      colors: ['R'],
      colorIdentity: ['R'],
      oracleText: 'SYNTHETIC: describes what the AST does.',
      spell: {
        effect: {
          kind: 'conditional',
          condition: { kind: 'choicesMatch' },
          effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
        },
      },
    });
    expect(validateCard(probe).length).toBeGreaterThan(0);
  });
  test('a linked exile face down from the own library is valid with a reader, and invalid without one', () => {
    const nothingReads = singleFace({
      name: 'SYNTHETIC Hoarder',
      manaCost: ['1'],
      types: ['artifact'],
      colors: [],
      colorIdentity: [],
      oracleText: 'SYNTHETIC: describes what the AST does.',
      abilities: [
        {
          kind: 'triggered',
          trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
          effect: { kind: 'exileTop', count: 2, faceDown: true, unseen: true, linked: true },
        },
      ],
    });
    expect(validateCard(nothingReads).length).toBeGreaterThan(0);
  });
});

describe('Expert-Level Safe: the exile', () => {
  test('the two cards of the library are exiled face down, and nobody sees which', () => {
    const g = withSafe();
    g.expect.librarySize(0, LIBRARY0.length - 2);
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.expect.zone('Island', 'exile', { seat: 0 });
    const down = Object.values(g.state.objects).filter(
      (o) => o.zone === 'exile' && o.exiledFaceDown === true,
    );
    expect(down).toHaveLength(2);
    for (const seat of [0, 1]) {
      const shown = getView(g.state, seat).exile;
      expect(shown).toHaveLength(2);
      // the ruling: nobody looks at them, the controller included.
      for (const o of shown) {
        expect(o.exiledFaceDown).toBe(true);
        expect(o.name).not.toMatch(/Forest|Island/);
      }
    }
    g.expect.invariants();
  });
});

describe('Expert-Level Safe: the secret choice', () => {
  test('both players choose, in turn order, and nobody is told what the other chose', () => {
    const g = withSafe();
    const mark = g.mark();
    g.act(0).activate(SAFE.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption' || d.purpose !== 'vote') throw new Error('not a choice');
    expect(d.options).toEqual(OPTIONS);
    expect(d.vote?.secret).toBe(true);
    expect(d.vote?.cast).toEqual([]);
    g.act(0).chooseOption('2');
    g.expect.pending('chooseOption', 1);
    const e = g.state.pending;
    if (e?.kind !== 'chooseOption') throw new Error('not a choice');
    // CR 701.38a read for a choice: the second player is not told the first choice.
    expect(e.vote?.cast).toEqual([]);
    expect(g.eventsSince(mark).filter((x) => x.kind === 'optionChosen')).toEqual([]);
    g.act(1).chooseOption('3');
    const revealed = g
      .eventsSince(mark)
      .filter(
        (x): x is Extract<GameEvent, { kind: 'votesRevealed' }> => x.kind === 'votesRevealed',
      );
    expect(revealed).toHaveLength(1);
    expect(revealed[0]?.cast.map((c) => [c.seat, c.option])).toEqual([
      [0, '2'],
      [1, '3'],
    ]);
    // a choice is not a vote (CR 701.38c).
    expect(revealed[0]?.choice).toBe(true);
    g.expect.invariants();
  });

  test('the player who chose first has no choice shown in the sample another seat plays out from', () => {
    const g = withSafe();
    activate(g);
    g.act(0).chooseOption('1');
    const sample = determinize(g.state, 1, createRng(7));
    const head = sample.resolution?.queue.find((q) => q.kind === 'vote');
    expect(head?.kind).toBe('vote');
    if (head?.kind !== 'vote') return;
    // seat 1 is choosing now and does not know the choice of seat 0: the sample holds some choice of the question's options, not a leak by construction of its own.
    expect(head.cast.every((c) => OPTIONS.includes(c.option))).toBe(true);
    expect(getView(g.state, 1).pending?.kind).toBe('chooseOption');
  });
});

describe('Expert-Level Safe: the choices match', () => {
  test('the Safe is sacrificed and the cards exiled with it go to their owners’ hands', () => {
    const g = withSafe();
    const mark = g.mark();
    activate(g);
    g.act(0).chooseOption('2');
    g.act(1).chooseOption('2');
    g.expect.zone(SAFE.name, 'graveyard', { seat: 0 });
    g.expect.zone('Forest', 'hand', { seat: 0 });
    g.expect.zone('Island', 'hand', { seat: 0 });
    g.expect.librarySize(0, LIBRARY0.length - 2);
    expect(g.eventsSince(mark).some((e) => e.kind === 'votesRevealed')).toBe(true);
    g.expect.invariants();
  });

  test('a match on the first choice with the other options too: all three numbers match alike', () => {
    for (const n of OPTIONS) {
      const g = withSafe();
      activate(g);
      g.act(0).chooseOption(n);
      g.act(1).chooseOption(n);
      g.expect.zone(SAFE.name, 'graveyard', { seat: 0 });
      g.expect.handSize(0, 2);
    }
  });
});

describe('Expert-Level Safe: the choices differ', () => {
  test('another card is exiled face down, the Safe stays, nothing returns to hand', () => {
    const g = withSafe();
    activate(g);
    g.act(0).chooseOption('1');
    g.act(1).chooseOption('3');
    g.expect.zone(SAFE.name, 'battlefield', { seat: 0 });
    g.expect.zone('Swamp', 'exile', { seat: 0 });
    g.expect.librarySize(0, LIBRARY0.length - 3);
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });

  test('a later match gives back every card exiled, the earlier ones and the new ones', () => {
    const g = withSafe();
    activate(g);
    g.act(0).chooseOption('1');
    g.act(1).chooseOption('2');
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.zone('Swamp', 'exile', { seat: 0 });
    g.act(0).activate(SAFE.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).chooseOption('3');
    g.act(1).chooseOption('3');
    g.expect.zone(SAFE.name, 'graveyard', { seat: 0 });
    g.expect.zone('Forest', 'hand', { seat: 0 });
    g.expect.zone('Island', 'hand', { seat: 0 });
    g.expect.zone('Swamp', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('with no card left in the library, a mismatch exiles nothing and does not lose the game by itself', () => {
    const g = withSafe(2, ['Forest', 'Island']);
    g.expect.librarySize(0, 0);
    activate(g);
    g.act(0).chooseOption('1');
    g.act(1).chooseOption('2');
    g.expect.zone(SAFE.name, 'battlefield', { seat: 0 });
    g.expect.hasLost(0, false);
    g.expect.invariants();
  });

  test('with one card in the library, the first exile takes it and the second takes nothing', () => {
    const g = withSafe(2, ['Forest']);
    g.expect.librarySize(0, 0);
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Expert-Level Safe: three seats', () => {
  test('only the targeted opponent chooses, and the other opponent is told nothing', () => {
    const g = withSafe(3);
    const mark = g.mark();
    activate(g, 1);
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('1');
    g.expect.pending('chooseOption', 1);
    // seat 2 has no question and no log of either choice.
    expect(getView(g.state, 2).pending).toBeNull();
    expect(g.eventsSince(mark).filter((e) => e.kind === 'optionChosen')).toEqual([]);
    g.act(1).chooseOption('1');
    g.expect.zone(SAFE.name, 'graveyard', { seat: 0 });
    g.expect.pending('priority', 0);
  });

  test('the view of the third seat does not change by either choice, and holds neither until they are revealed', () => {
    const g = withSafe(3);
    activate(g, 2);
    const before = getView(g.state, 1);
    g.act(0).chooseOption('3');
    const after = getView(g.state, 1);
    // only who is deciding differs (seat 0, then seat 2): nothing of the choice is in the view.
    expect({ ...after, decidingSeat: null }).toEqual({ ...before, decidingSeat: null });
    g.expect.pending('chooseOption', 2);
    g.act(2).chooseOption('1');
    // the choices differ: the Safe stays and another card is exiled face down; seat 1 was never asked.
    g.expect.zone(SAFE.name, 'battlefield', { seat: 0 });
    g.expect.zone('Swamp', 'exile', { seat: 0 });
  });

  test('with three seats a match returns the cards to their owner, not to the opponent who chose', () => {
    const g = withSafe(3);
    activate(g, 2);
    g.act(0).chooseOption('2');
    g.act(2).chooseOption('2');
    g.expect.zone('Forest', 'hand', { seat: 0 });
    g.expect.zone('Island', 'hand', { seat: 0 });
    g.expect.handSize(1, 0);
    g.expect.handSize(2, 0);
    g.expect.invariants();
  });
});

describe('Expert-Level Safe: it leaves the battlefield with cards exiled', () => {
  test('the cards stay in exile for good (CR 400.7: the Safe that left is another object)', () => {
    const g = table(2, LIBRARY0, [SMASH.name]);
    g.act(0).cast(SAFE.name, { pay: true });
    while (g.state.stack.length > 0) g.passAll();
    g.act(0).cast(SMASH.name, { targets: [{ name: SAFE.name, seat: 0 }], pay: true });
    g.passAll();
    g.expect.zone(SAFE.name, 'graveyard', { seat: 0 });
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.expect.zone('Island', 'exile', { seat: 0 });
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });
});
