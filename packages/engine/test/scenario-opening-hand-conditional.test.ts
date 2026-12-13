// "If this card is in your opening hand and you're not the starting player, you may begin the game with it on the battlefield with a luck counter on it. If you do, exile a card from
// your hand." (Gemstone Caverns shape; CR 103.1, 103.6, 122.6): only a player who is not the starting player is asked, the card enters with its counter, and the player then exiles a
// card of their choice from their hand. The card is SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type DeckConfig, deckOf, type PendingDecision } from '../src/index';
import { type ScenarioGame, startGame } from '../src/testing/index';

const CAVERNS = 'SYNTHETIC Opening Caverns';
const caverns: CardDefinition = singleFace({
  name: CAVERNS,
  manaCost: null,
  types: ['land'],
  supertypes: ['legendary'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'beginGameOnBattlefield',
        notStartingPlayer: true,
        counter: { counter: 'luck', count: 1 },
        exileFromHand: true,
      },
    },
  ],
});

const deck = (commander: string): DeckConfig => ({
  cards: [...deckOf([[commander, 1]]), ...Array.from({ length: 99 }, () => caverns)],
  commanders: [0],
});

const start = () =>
  startGame({
    seed: 3,
    decks: [deck('Isamaru, Hound of Konda'), deck('Yargle, Glutton of Urborg')],
  });

const pending = (g: ScenarioGame): PendingDecision | null => g.state.pending;

function keepAll(g: ScenarioGame): void {
  g.act(g.state.turn.activeSeat).keep();
  g.act(1 - g.state.turn.activeSeat).keep();
}

describe('the static is valid', () => {
  const base = caverns.faces[0]?.abilities[0];
  const issues = (counter: unknown) =>
    validateCard({
      ...caverns,
      faces: [
        {
          ...caverns.faces[0],
          abilities: [
            {
              kind: 'static',
              static: { ...(base?.kind === 'static' ? base.static : {}), counter },
            },
          ],
        },
      ],
    } as unknown as CardDefinition).map((i) => i.message);

  test('a counter is a named kind and a count of at least one', () => {
    expect(issues({ counter: 'luck', count: 1 })).toEqual([]);
    expect(issues({ counter: 'luck', count: 0 })).not.toEqual([]);
    expect(issues({ counter: '', count: 1 })).not.toEqual([]);
  });
});

describe('CR 103.6: begin the game with it on the battlefield, not as the starting player', () => {
  test('only the player who is not the starting player is asked, and the card enters with a counter', () => {
    const g = start();
    const first = g.state.turn.activeSeat;
    const other = 1 - first;
    keepAll(g);
    const d = pending(g);
    if (d?.kind !== 'confirmOptional' || d.purpose !== 'openingHand') {
      throw new Error(`expected the opening-hand question, got ${d?.kind}`);
    }
    expect(d.seat).toBe(other);
    g.act(other).accept();
    const onBf = g.state.battlefield.filter((id) => g.state.objects[id]?.controller === other);
    expect(onBf).toHaveLength(1);
    const first0 = onBf[0];
    if (first0 === undefined) throw new Error('nothing on the battlefield');
    const obj = g.state.objects[first0];
    expect(obj?.counters).toMatchObject({ luck: 1 });
  });

  test('then a card of their choice is exiled from their hand, and the rest are asked about in turn', () => {
    const g = start();
    const first = g.state.turn.activeSeat;
    const other = 1 - first;
    keepAll(g);
    g.act(other).accept();
    const q = pending(g);
    if (q?.kind !== 'chooseCards' || q.purpose !== 'openingExile') {
      throw new Error(`expected the exile choice, got ${q?.kind}`);
    }
    expect(q.seat).toBe(other);
    expect(q.legal).toHaveLength(6);
    const choice = q.legal[2];
    if (choice === undefined) throw new Error('no card');
    expect(g.act(other).try.action({ kind: 'chooseCards', objects: [choice] })).toMatchObject({
      ok: true,
    });
    expect(g.state.exile).toHaveLength(1);
    expect(g.state.seats[other]?.hand).toHaveLength(5);
    // The other cards of the hand are asked about as before: decline all, the first turn begins.
    for (let i = 0; i < 5; i += 1) {
      const next = pending(g);
      if (next?.kind !== 'confirmOptional') break;
      g.act(next.seat).decline();
    }
    g.expect.step('upkeep', { active: first, turn: 1 });
    g.expect.invariants();
  });

  test('declining leaves the card in hand and asks nothing more of it', () => {
    const g = start();
    const other = 1 - g.state.turn.activeSeat;
    keepAll(g);
    for (let i = 0; i < 7; i += 1) {
      const d = pending(g);
      if (d?.kind !== 'confirmOptional') break;
      expect(d.seat).toBe(other);
      g.act(other).decline();
    }
    expect(pending(g)?.kind).not.toBe('chooseCards');
    expect(g.state.seats[other]?.hand).toHaveLength(7);
  });

  test('the chosen card must be one of the hand', () => {
    const g = start();
    const other = 1 - g.state.turn.activeSeat;
    keepAll(g);
    g.act(other).accept();
    expect(g.act(other).try.action({ kind: 'chooseCards', objects: [] })).toMatchObject({
      ok: false,
    });
  });
});
