// Expert-Level Safe: the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction
// with two and three seats. Pins: CR 101.4 (simultaneous choices), CR 701.38a read for a choice ("secretly ... then revealed"), CR 607.2a (cards exiled with the permanent), CR 406.3 (face
// down, nobody looks at them: the ruling says its controller may not), CR 701.21a (sacrifice), CR 400.7 (the Safe that left remembers nothing). The CR text was not available to check them.
// The synthetic scenario is packages/engine/test/scenario-xx-secret-number-safe.test.ts.
import { readFileSync } from 'node:fs';
import {
  type CardDefinition,
  createRng,
  determinize,
  type GameEvent,
  getView,
  validateCard,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const SAFE = real('Expert-Level Safe');
// Seat 0's library, top first: the two cards the Safe takes, then the ones a mismatch takes one by one.
const LIBRARY0 = ['Forest', 'Island', 'Swamp', 'Mountain', 'Plains', 'Forest'];

function table(seats: 2 | 3, library0: readonly string[] = LIBRARY0) {
  let b = scenario({ seats }).define(SAFE);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b
      .seat(seat)
      .life(20)
      .hand(...(seat === 0 ? [SAFE.name] : []))
      .battlefield(...(seat === 0 ? ['Mountain', 'Mountain', 'Mountain'] : []))
      .library(...(seat === 0 ? library0 : Array.from({ length: 8 }, () => 'Plains')));
  }
  return b.at('precombatMain', { active: 0 }).build();
}

function withSafe(seats: 2 | 3 = 2, library0?: readonly string[]) {
  const g = table(seats, library0);
  g.act(0).cast(SAFE.name, { pay: true });
  while (g.state.stack.length > 0) g.passAll();
  return g;
}

function activate(g: ReturnType<typeof table>, target = 1): void {
  g.act(0).activate(SAFE.name, { targets: [{ player: target }], pay: true });
  g.passAll();
}

describe('Expert-Level Safe as the grammar reads it', () => {
  test('the card is valid and lowers to the choice, the test of the match and both exiles', () => {
    expect(validateCard(SAFE)).toEqual([]);
    const abilities = SAFE.faces[0]?.abilities ?? [];
    expect(abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: { kind: 'exileTop', count: 2, faceDown: true, unseen: true, linked: true },
    });
    expect(abilities[1]).toMatchObject({
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['1'] }, { kind: 'tap' }],
      targets: [{ id: 't1', what: { kind: 'player', filter: 'opponent' } }],
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'eachPlayerChooses',
            players: { kind: 'all', of: [{ kind: 'you' }, { kind: 'target', id: 't1' }] },
            options: ['1', '2', '3'],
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
      },
    });
  });
});

describe('Expert-Level Safe', () => {
  test('it exiles two cards face down as it enters, and nobody looks at them', () => {
    const g = withSafe();
    g.expect.librarySize(0, LIBRARY0.length - 2);
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.expect.zone('Island', 'exile', { seat: 0 });
    for (const seat of [0, 1]) {
      for (const o of getView(g.state, seat).exile) {
        expect(o.exiledFaceDown).toBe(true);
        expect(o.name).not.toMatch(/Forest|Island/);
      }
    }
    g.expect.invariants();
  });

  test('matching choices sacrifice it and give every card exiled with it to its owner', () => {
    const g = withSafe();
    const mark = g.mark();
    activate(g);
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('3');
    g.expect.pending('chooseOption', 1);
    // nobody is told the first choice, and nothing is logged until both are in.
    expect(g.eventsSince(mark).filter((e) => e.kind === 'optionChosen')).toEqual([]);
    g.act(1).chooseOption('3');
    const revealed = g
      .eventsSince(mark)
      .filter(
        (e): e is Extract<GameEvent, { kind: 'votesRevealed' }> => e.kind === 'votesRevealed',
      );
    expect(revealed.map((e) => e.cast.map((c) => [c.seat, c.option]))).toEqual([
      [
        [0, '3'],
        [1, '3'],
      ],
    ]);
    g.expect.zone(SAFE.name, 'graveyard', { seat: 0 });
    g.expect.zone('Forest', 'hand', { seat: 0 });
    g.expect.zone('Island', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('different choices exile another card face down and keep the Safe', () => {
    const g = withSafe();
    activate(g);
    g.act(0).chooseOption('1');
    g.act(1).chooseOption('2');
    g.expect.zone(SAFE.name, 'battlefield', { seat: 0 });
    g.expect.zone('Swamp', 'exile', { seat: 0 });
    g.expect.librarySize(0, LIBRARY0.length - 3);
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });

  test('a later match gives back the cards of the first exile and of every mismatch', () => {
    const g = withSafe();
    activate(g);
    g.act(0).chooseOption('1');
    g.act(1).chooseOption('2');
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.act(0).activate(SAFE.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).chooseOption('2');
    g.act(1).chooseOption('2');
    for (const card of ['Forest', 'Island', 'Swamp']) g.expect.zone(card, 'hand', { seat: 0 });
    g.expect.zone(SAFE.name, 'graveyard', { seat: 0 });
  });

  test('with fewer than two cards in the library the Safe exiles what there is', () => {
    const g = withSafe(2, ['Forest']);
    g.expect.librarySize(0, 0);
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.expect.hasLost(0, false);
    activate(g);
    g.act(0).chooseOption('1');
    g.act(1).chooseOption('3');
    g.expect.zone(SAFE.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('three seats: only the target opponent chooses and the other one sees neither choice', () => {
    const g = withSafe(3);
    const mark = g.mark();
    activate(g, 2);
    g.expect.pending('chooseOption', 0);
    const before = getView(g.state, 1);
    g.act(0).chooseOption('2');
    expect({ ...getView(g.state, 1), decidingSeat: null }).toEqual({
      ...before,
      decidingSeat: null,
    });
    g.expect.pending('chooseOption', 2);
    // the sample another seat's AI plays out from holds no choice of seat 0.
    const sample = determinize(g.state, 2, createRng(7));
    const head = sample.resolution?.queue.find((q) => q.kind === 'vote');
    expect(
      head?.kind === 'vote' && head.cast.every((c) => ['1', '2', '3'].includes(c.option)),
    ).toBe(true);
    g.act(2).chooseOption('2');
    g.expect.zone(SAFE.name, 'graveyard', { seat: 0 });
    g.expect.handSize(1, 0);
    g.expect.handSize(2, 0);
    expect(g.eventsSince(mark).filter((e) => e.kind === 'votesRevealed')).toHaveLength(1);
    g.expect.invariants();
  });
});
