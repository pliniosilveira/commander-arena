// "Look at the top five cards of your library. For each card, put that card into your graveyard unless you pay 2 life. Then put the rest into your hand." (the Moonlight Bargain
// shape): `lookAtTop` with `take.payLife`.
// Pins: CR 701.20e (looking at cards shows them to that player only), CR 119.4 (a player may pay life only if their life total is at least the amount, so only as many cards as
// they can pay for can be kept), CR 119.3 and 603.2 (each payment is its own loss of life: "whenever you lose life" triggers once for each card), CR 608.2c (the instructions
// are followed in order: the cards not paid for go to the graveyard, then the rest go into the hand together), CR 401.2 (a library of fewer cards is looked at in full).
// The cards are SYNTHETIC (src/cards/fixtures/synthetic-look-pay-life.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';

const BARGAIN = 'SYNTHETIC Life Bargain';
const WATCHER = 'SYNTHETIC Life Watcher';
const TOP = ['Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Serra Angel', 'Sol Ring'] as const;

const names = (g: ScenarioGame, seat: 0 | 1, zone: 'hand' | 'graveyard' | 'library'): string[] =>
  (g.state.seats[seat]?.[zone] ?? []).map((id) => {
    const obj = g.state.objects[id];
    const card = obj?.card == null ? undefined : g.state.cards[obj.card];
    return card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
  });

/** Seat 0 at 4 mana with the Bargain, `life` life and `library` (top first); the watcher is on the battlefield when `watched`. */
const game = (life: number, library: readonly string[], watched = false): ScenarioGame => {
  const b = scenario().seat(0).life(life).hand(BARGAIN).battlefield('Swamp', 'Swamp', 'Swamp');
  if (watched) b.battlefield(WATCHER);
  return b
    .library(...library)
    .seat(1)
    .library('Island', 'Island')
    .at('precombatMain')
    .build();
};

const cast = (g: ScenarioGame): void => {
  g.act(0).cast(BARGAIN, { pay: true });
  g.passAll();
};

describe('the cards are valid', () => {
  test.each([BARGAIN, WATCHER])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
});

describe('payLife is validated', () => {
  const withTake = (patch: Record<string, unknown>, rest: string = 'graveyard'): string => {
    const card = syntheticCard(BARGAIN);
    const face = card.faces[0];
    const effect = face?.spell?.effect;
    if (face === undefined || face.spell === undefined || effect?.kind !== 'lookAtTop') {
      throw new Error('no lookAtTop spell');
    }
    const bad = {
      ...card,
      faces: [
        {
          ...face,
          spell: {
            ...face.spell,
            effect: { ...effect, rest, take: { ...effect.take, ...patch } },
          },
        },
      ],
    };
    return validateCard(bad as never)
      .map((i) => i.message)
      .join('\n');
  };

  test.each([
    ['a payLife of 0', { payLife: 0 }, 'graveyard'],
    ['a fractional payLife', { payLife: 1.5 }, 'graveyard'],
    ['cards looked at and shown (not hidden)', { hidden: undefined }, 'graveyard'],
    ['a rest that is not the graveyard', {}, 'hand'],
    ['a max below the count', { max: 3 }, 'graveyard'],
    ['a minimum', { min: 1 }, 'graveyard'],
    ['a destination other than the hand', { to: 'battlefield' }, 'graveyard'],
  ] as const)('refused: %s', (_label, patch, rest) => {
    expect(withTake({ ...patch }, rest)).toContain('payLife is a whole number');
  });

  test('the shape of the Bargain is accepted', () => {
    expect(withTake({})).toBe('');
  });
});

describe('look at the top five, pay 2 life for each card to keep, the rest go into the graveyard', () => {
  test('the question shows the five cards to the player alone and allows as many as the life pays for (CR 701.20e, 119.4)', () => {
    const g = game(20, [...TOP, 'Island']);
    cast(g);
    const d = chooseCardsDecision(g);
    expect(d).toMatchObject({ purpose: 'lookTake', seat: 0, min: 0, max: 5, reveal: false });
    expect(d.legal).toHaveLength(5);
    expect(d.lifePerCard).toBe(2);
    expect(g.view(0).pendingCards?.map((c) => c.name)).toEqual([...TOP]);
    // The card after the five is not part of it.
    expect(g.view(1).pendingCards).toBeUndefined();
  });

  test('keeping two: they go into the hand together, each paid for with 2 life, the other three into the graveyard', () => {
    const g = game(20, [...TOP, 'Island']);
    cast(g);
    g.act(0).chooseCards('Giant Spider', 'Sol Ring');
    g.expect.life(0, 16);
    expect(names(g, 0, 'hand').slice().sort()).toEqual(['Giant Spider', 'Sol Ring']);
    expect(names(g, 0, 'graveyard').slice().sort()).toEqual(
      ['Grizzly Bears', 'Llanowar Elves', 'Serra Angel', BARGAIN].sort(),
    );
    expect(names(g, 0, 'library')).toEqual(['Island']);
    // Nothing was revealed: no cardsRevealed event, and a life payment per card.
    expect(g.eventsSince(0).some((e) => e.kind === 'cardsRevealed')).toBe(false);
    expect(
      g
        .eventsSince(0)
        .filter((e) => e.kind === 'lifeChanged' && e.seat === 0 && e.to < e.from)
        .map((e) => (e.kind === 'lifeChanged' ? [e.from, e.to] : [])),
    ).toEqual([
      [20, 18],
      [18, 16],
    ]);
    g.expect.invariants();
  });

  test('keeping none: all five go into the graveyard and no life is paid', () => {
    const g = game(20, [...TOP, 'Island']);
    cast(g);
    g.act(0).chooseCards();
    g.expect.life(0, 20);
    expect(names(g, 0, 'hand')).toEqual([]);
    expect(names(g, 0, 'graveyard')).toHaveLength(6); // five cards and the sorcery
    expect(names(g, 0, 'library')).toEqual(['Island']);
  });

  test('keeping all five costs 10 life', () => {
    const g = game(12, [...TOP, 'Island']);
    cast(g);
    g.act(0).chooseCards(...TOP);
    g.expect.life(0, 2);
    expect(names(g, 0, 'hand')).toHaveLength(5);
    expect(names(g, 0, 'library')).toEqual(['Island']);
  });

  test('with 5 life only two cards can be paid for (CR 119.4): the question allows at most two', () => {
    const g = game(5, [...TOP, 'Island']);
    cast(g);
    const d = chooseCardsDecision(g);
    expect(d.max).toBe(2);
    expect(() => g.act(0).chooseCards('Grizzly Bears', 'Giant Spider', 'Sol Ring')).toThrow();
    g.act(0).chooseCards('Grizzly Bears', 'Giant Spider');
    g.expect.life(0, 1);
  });

  test('paying with exactly 2 life is allowed and leaves 0 (the player then loses the game)', () => {
    const g = game(2, [...TOP, 'Island']);
    cast(g);
    expect(chooseCardsDecision(g).max).toBe(1);
    g.act(0).chooseCards('Serra Angel');
    g.expect.life(0, 0);
    expect(g.state.seats[0]?.hasLost).toBe(true);
  });

  test('with 1 life nothing can be paid: nobody is asked and the five go into the graveyard', () => {
    const g = game(1, [...TOP, 'Island']);
    cast(g);
    g.expect.pending('priority', 0);
    expect(names(g, 0, 'graveyard')).toHaveLength(6);
    expect(names(g, 0, 'hand')).toEqual([]);
    g.expect.life(0, 1);
  });

  test('a library of three cards is looked at in full (CR 401.2)', () => {
    const g = game(20, ['Grizzly Bears', 'Giant Spider', 'Sol Ring']);
    cast(g);
    const d = chooseCardsDecision(g);
    expect(d.legal).toHaveLength(3);
    g.act(0).chooseCards('Sol Ring');
    expect(names(g, 0, 'hand')).toEqual(['Sol Ring']);
    expect(names(g, 0, 'graveyard').slice().sort()).toEqual(
      ['Giant Spider', 'Grizzly Bears', BARGAIN].sort(),
    );
    expect(names(g, 0, 'library')).toEqual([]);
  });

  test('an empty library asks nothing', () => {
    const g = game(20, []);
    cast(g);
    g.expect.pending('priority', 0);
    g.expect.life(0, 20);
  });

  test('each payment is its own loss of life: "whenever you lose life" triggers once for each card kept (CR 119.3, 603.2)', () => {
    const g = game(20, [...TOP, 'Island'], true);
    cast(g);
    g.act(0).chooseCards('Grizzly Bears', 'Giant Spider', 'Sol Ring');
    g.passAll();
    g.expect.life(0, 14);
    g.expect.counters(WATCHER, { '+1/+1': 3 });
    g.expect.invariants();
  });
});
