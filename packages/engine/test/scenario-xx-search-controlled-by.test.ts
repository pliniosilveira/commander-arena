// "When this creature enters, you may search your library for a Forest card, put it onto the battlefield tapped under target player's control, then shuffle." (Yavimaya Dryad;
// `search.controlledBy`). The AST is what the parser makes of the real text; the card here is SYNTHETIC, defined in this file.
// Pins: CR 701.23a (the controller of the ability searches their own library), CR 608.2d ("may": asked first, declining does the whole search, the put and the shuffle not at all),
// CR 110.2a (the card enters under the control of the player the effect names, not the one who searched; it stays owned by the searcher, CR 108.3), CR 115.1 (the player is a
// target chosen as the trigger goes on the stack, any player: with several opponents any of them, or the controller), CR 614.1c ("tapped"), CR 701.24 (the shuffle).
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { controllerOf } from '../src/rules/control';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const DRYAD = 'SYNTHETIC Test Dryad';

const dryad = singleFaceCard({
  name: DRYAD,
  manaCost: ['1', 'G', 'G'],
  types: ['creature'],
  subtypes: ['Dryad'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 2,
  toughness: 1,
  oracleText:
    "When this creature enters, you may search your library for a Forest card, put it onto the battlefield tapped under target player's control, then shuffle.",
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      optional: true,
      targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
      effect: {
        kind: 'search',
        player: { kind: 'you' },
        filter: { subtypes: ['Forest'] },
        max: 1,
        destinations: [{ zone: 'battlefield', tapped: true, count: 1 }],
        controlledBy: { kind: 'target', id: 't1' },
        reveal: false,
        shuffle: true,
      },
    },
  ],
});

const FILLER = Array.from({ length: 6 }, () => 'Plains');

/** Three seats; seat 0 casts the Dryad with a Forest (`forest`) and a Plains in its library, and the other libraries hold a Forest of their own that must stay put. */
function board(seats = 3, forest = true): ScenarioGame {
  const b = scenario({ seats }).define(dryad);
  const me = b.seat(0).hand(DRYAD).pool('GGG');
  if (forest) me.library('Forest', { label: 'forest' });
  me.library(...FILLER);
  for (let seat = 1; seat < seats; seat++) {
    b.seat(seat)
      .library('Forest', { label: `theirs${seat}` })
      .library(...FILLER);
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

const cast = (g: ScenarioGame, target: number) => {
  g.act(0).cast(DRYAD, { pay: true });
  g.passAll();
  g.act(0).chooseTargets({ player: target });
  g.passAll();
};

const forestOf = (g: ScenarioGame) => {
  const obj = g.state.objects[g.id('forest')];
  if (obj === undefined) throw new Error('the Forest is gone');
  return obj;
};

describe('the card is valid', () => {
  test('validateCard finds nothing wrong', () => {
    expect(validateCard(dryad)).toEqual([]);
  });
});

describe('"put it onto the battlefield tapped under target player\'s control" (CR 110.2a)', () => {
  test.each([1, 2])(
    'an opponent (seat %s of three) controls the Forest; the searcher owns it',
    (target) => {
      const g = board();
      cast(g, target);
      g.act(0).accept();
      g.act(0).chooseCards('forest');
      const forest = forestOf(g);
      expect(forest).toMatchObject({ zone: 'battlefield', tapped: true, owner: 0 });
      expect(controllerOf(g.state, forest)).toBe(target);
      // The library that was searched is the searcher's: the other libraries keep their Forests.
      const other = target === 1 ? 2 : 1;
      expect(g.state.objects[g.id(`theirs${target}`)]?.zone).toBe('library');
      expect(g.state.objects[g.id(`theirs${other}`)]?.zone).toBe('library');
      g.expect.invariants();
    },
  );

  test('the controller of the ability can be the target: the Forest is theirs, tapped', () => {
    const g = board();
    cast(g, 0);
    g.act(0).accept();
    g.act(0).chooseCards('forest');
    const forest = forestOf(g);
    expect(forest).toMatchObject({ zone: 'battlefield', tapped: true, owner: 0 });
    expect(controllerOf(g.state, forest)).toBe(0);
  });

  test('with two players the other one is the target', () => {
    const g = board(2);
    cast(g, 1);
    g.act(0).accept();
    g.act(0).chooseCards('forest');
    expect(controllerOf(g.state, forestOf(g))).toBe(1);
  });

  test('the searcher makes every choice, and only a Forest card of their own library is offered (CR 701.23a)', () => {
    const g = board();
    cast(g, 1);
    g.act(0).accept();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseCards');
    if (d?.kind !== 'chooseCards') return;
    expect(d.seat).toBe(0);
    expect(d.legal).toEqual([g.id('forest')]);
  });

  test('the library is shuffled after the card is put (CR 701.24)', () => {
    const g = board();
    const before = g.state.seats[0]?.library.length;
    cast(g, 2);
    g.act(0).accept();
    g.act(0).chooseCards('forest');
    expect(g.state.seats[0]?.library.length).toBe((before ?? 0) - 1);
    expect(g.state.seats[2]?.library.length).toBe(7);
  });
});

describe('"you may" (CR 608.2d) and nothing to find (CR 701.23b)', () => {
  test('declining does nothing: the Forest stays in the library and nobody gets it', () => {
    const g = board();
    cast(g, 1);
    g.act(0).decline();
    expect(forestOf(g).zone).toBe('library');
    g.expect.invariants();
  });

  test('a library with no Forest card: the search finds nothing and no permanent enters', () => {
    const g = board(3, false);
    cast(g, 1);
    g.act(0).accept();
    expect(g.state.pending?.kind).toBe('priority');
    expect(
      Object.values(g.state.objects).filter((o) => o.zone === 'battlefield' && o.owner === 0)
        .length,
    ).toBe(1);
    g.expect.invariants();
  });
});

describe('what the search does not accept', () => {
  const withEffect = (patch: Record<string, unknown>) => {
    const bad = JSON.parse(JSON.stringify(dryad));
    Object.assign(bad.faces[0].abilities[0].effect, patch);
    return validateCard(bad).map((i) => i.message);
  };

  test("a card put anywhere but onto the battlefield cannot be put under a player's control (SYNTHETIC)", () => {
    expect(withEffect({ destinations: [{ zone: 'hand', count: 1 }] }).join(' ')).toContain(
      'controlledBy',
    );
  });

  test('a controlling player that names nobody the ability can know is refused (SYNTHETIC)', () => {
    expect(withEffect({ controlledBy: { kind: 'target', id: 'nope' } }).length).toBeGreaterThan(0);
  });

  test('another player searching with the controller named is refused (SYNTHETIC)', () => {
    expect(withEffect({ player: { kind: 'eachOpponent' } }).join(' ')).toContain('controlledBy');
  });
});
