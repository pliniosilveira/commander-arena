// "Search your library for a red or white instant card with mana value 4 or less and cast that card without paying its mana cost. Then shuffle." (Sunforger's ability):
// a `search` whose only destination is `cast`: the card found is cast as the effect resolves, then the library is shuffled.
// Pins: CR 701.23 (search: a stated quality may find nothing), CR 608.2g (the card is cast while the effect resolves: the steps of CR 601.2a-i, no timing restriction, no
// player receives priority, the resolution goes on), CR 118.9 (without paying its mana cost: no alternative cost, mandatory additional costs are paid), CR 107.3b (an
// {X} in the cost is 0), CR 701.24 (the shuffle comes after the cast; a card that could not be cast stays in the library and is shuffled with it), CR 105.1 and 202.2
// (a red or white card: a card of either color, or both). Cards are SYNTHETIC (src/cards/fixtures/synthetic-search-cast.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';
import { chooseCardsDecision, choosePermanentDecision } from './pending-helpers';

const TUTOR = 'SYNTHETIC Free Tutor'; // sorcery {R}{W}
const BLADE = 'SYNTHETIC Tutor Blade'; // {R}{W}: the same search as an ability
const BOLT = 'Lightning Bolt'; // red instant, mana value 1, 3 damage to any target
const WHITE_WARD = 'SYNTHETIC White Ward'; // white instant {1}{W}: gain 4
const BOROS_WARD = 'SYNTHETIC Boros Ward'; // red and white instant {R}{W}: gain 6
const COSTLY = 'SYNTHETIC Costly Red Ward'; // red instant, mana value 5
const STUDY = 'SYNTHETIC Red Study'; // red sorcery
const FIREBALL = 'SYNTHETIC Red Fireball'; // red instant {X}{R}: X damage to any target
const BLACK_WARD = 'SYNTHETIC Black Ward'; // black instant
const OFFERING = 'SYNTHETIC Offering Bolt'; // red instant {1}{R}, sacrifice an artifact or creature as an additional cost: 4 damage to target creature
const MURDER = 'Murder'; // black instant
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 5 }, () => 'Plains');

const WANTED = [BOLT, WHITE_WARD, BOROS_WARD];

// Two more lands than the tutor costs, so that a cast that charged mana would show.
const game = (
  library: readonly string[],
  opts: { readonly battlefield?: readonly string[] } = {},
) =>
  scenario()
    .seat(0)
    .life(20)
    .hand(TUTOR)
    .battlefield('Mountain', 'Plains', 'Mountain', 'Plains', ...(opts.battlefield ?? []))
    .library(...library, ...FILLER)
    .seat(1)
    .life(20)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

/** How many lands seat 0 controls are tapped. */
const tappedLands = (g: ScenarioGame): number =>
  ['Mountain', 'Plains']
    .flatMap((name) => g.find({ name, zone: 'battlefield', seat: 0 }))
    .filter((o) => o.tapped).length;

/** Cast the tutor and answer the search with `card` (a name in the library), leaving the game at the question of the cast or after it. */
function found(g: ScenarioGame, card: string): void {
  g.act(0).cast(TUTOR, { pay: true });
  g.passAll();
  g.act(0).chooseCards(card);
}

describe('the cards are valid', () => {
  test.each([TUTOR, BLADE, WHITE_WARD, BOROS_WARD, COSTLY, STUDY, FIREBALL, BLACK_WARD])(
    '%s',
    (name) => {
      expect(validateCard(syntheticCard(name))).toEqual([]);
    },
  );
});

describe('the search: red or white instants with mana value 4 or less (CR 701.23, 105.1)', () => {
  test('a red card, a white card and a red and white card are offered; nothing else is', () => {
    const g = game([BOLT, WHITE_WARD, BOROS_WARD, COSTLY, STUDY, BLACK_WARD, MURDER, BEARS]);
    g.act(0).cast(TUTOR, { pay: true });
    g.passAll();
    const d = chooseCardsDecision(g);
    expect(d.purpose).toBe('search');
    expect(d.zone).toBe('library');
    // CR 701.23b: a stated quality: the player may find nothing.
    expect(d.min).toBe(0);
    expect(d.max).toBe(1);
    expect([...d.legal].sort()).toEqual(WANTED.map((n) => g.id(n)).sort());
    expect(d.prompt).toContain('cast it');
  });

  test("another player's library is not searched", () => {
    const g = scenario()
      .seat(0)
      .hand(TUTOR)
      .battlefield('Mountain', 'Plains')
      .library(WHITE_WARD, ...FILLER)
      .seat(1)
      .library(BOLT, ...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(TUTOR, { pay: true });
    g.passAll();
    expect(chooseCardsDecision(g).legal).toEqual([g.id(WHITE_WARD)]);
  });
});

describe('the cast (CR 608.2g, 118.9): the card found is cast as the effect resolves, for free', () => {
  test('the Bolt is cast without paying: the lands stay untapped, it targets, resolves and is a spell of the searcher', () => {
    const g = game([BOLT, WHITE_WARD]);
    found(g, BOLT);
    // The question of the cast: one card, which must be cast (the player may not keep it).
    const ask = chooseCardsDecision(g);
    expect(ask.purpose).toBe('cast');
    expect(ask.zone).toBe('library');
    expect(ask.legal).toEqual([g.id(BOLT)]);
    expect(ask.min).toBe(1);
    g.act(0).chooseCards(BOLT);
    g.act(0).chooseTargets({ player: 1 });
    // On the stack above the tutor, which is still resolving (CR 608.2g): nobody got priority in between.
    g.expect.zone(BOLT, 'stack', { seat: 0 });
    // Only the tutor's {R}{W} was paid: two of the four lands are tapped.
    expect(tappedLands(g)).toBe(2);
    g.passAll();
    g.expect.life(1, 17);
    g.expect.zone(BOLT, 'graveyard', { seat: 0 });
    g.expect.zone(TUTOR, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('the resolution goes on after the cast (CR 608.2g): the tutor is already in the graveyard, the Bolt waits on the stack', () => {
    const g = game([BOLT]);
    found(g, BOLT);
    g.act(0).chooseCards(BOLT);
    g.act(0).chooseTargets({ player: 1 });
    g.expect.stack([BOLT]);
    g.expect.zone(TUTOR, 'graveyard', { seat: 0 });
    g.expect.pending('priority', 0);
  });

  test('a white card with no targets is cast and resolves', () => {
    const g = game([WHITE_WARD]);
    found(g, WHITE_WARD);
    g.act(0).chooseCards(WHITE_WARD);
    g.passAll();
    g.expect.life(0, 24);
    g.expect.zone(WHITE_WARD, 'graveyard', { seat: 0 });
  });

  test('a red and white card can be found by either color', () => {
    const g = game([BOROS_WARD]);
    found(g, BOROS_WARD);
    g.act(0).chooseCards(BOROS_WARD);
    g.passAll();
    g.expect.life(0, 26);
  });

  test('the library is shuffled after the cast and has one card fewer', () => {
    const before = [BOLT, WHITE_WARD, STUDY, BEARS, MURDER];
    let reordered = false;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const g = scenario()
        .seed(seed)
        .seat(0)
        .hand(TUTOR)
        .battlefield('Mountain', 'Plains')
        .library(...before, ...FILLER)
        .seat(1)
        .library(...FILLER)
        .at('precombatMain', { active: 0, turn: 3 })
        .build();
      const order = [...(g.state.seats[0]?.library ?? [])];
      const ward = g.id(WHITE_WARD);
      g.act(0).cast(TUTOR, { pay: true });
      g.passAll();
      g.act(0).chooseCards(WHITE_WARD);
      g.act(0).chooseCards(WHITE_WARD);
      const after = g.state.seats[0]?.library ?? [];
      const rest = order.filter((id) => id !== ward);
      expect(after).toHaveLength(order.length - 1);
      expect([...after].sort()).toEqual([...rest].sort());
      if (after.join() !== rest.join()) reordered = true;
      g.expect.invariants();
    }
    expect(reordered).toBe(true);
  });

  test('the shuffle happens after the cast: the event log has the search, the cast, then the shuffle', () => {
    const g = game([WHITE_WARD]);
    found(g, WHITE_WARD);
    const mark = g.mark();
    g.act(0).chooseCards(WHITE_WARD);
    const kinds = g.eventsSince(mark).map((e) => e.kind);
    expect(kinds.indexOf('spellCast')).toBeGreaterThanOrEqual(0);
    expect(kinds.indexOf('libraryShuffled')).toBeGreaterThan(kinds.indexOf('spellCast'));
  });
});

describe('X and additional costs (rulings: X is 0, mandatory additional costs are paid)', () => {
  test('a spell with {X} in its cost is cast with X = 0: nobody is asked for X and it deals no damage', () => {
    const g = game([FIREBALL]);
    found(g, FIREBALL);
    g.act(0).chooseCards(FIREBALL);
    // No chooseX: the cost paid has no X, so X is 0 (CR 107.3b).
    g.act(0).chooseTargets({ player: 1 });
    expect(g.state.objects[g.id({ name: FIREBALL, zone: 'stack' })]?.stack?.x ?? 0).toBe(0);
    g.passAll();
    g.expect.life(1, 20);
    g.expect.zone(FIREBALL, 'graveyard', { seat: 0 });
  });

  test('a mandatory additional cost is paid: the caster sacrifices a creature to cast the card found', () => {
    const g = scenario()
      .seat(0)
      .hand(TUTOR)
      .battlefield('Mountain', 'Plains', 'Mountain', 'Plains')
      .battlefield(BEARS, { label: 'mine' })
      .battlefield('Wall of Stone', { label: 'wall' })
      .library(OFFERING, ...FILLER)
      .seat(1)
      .battlefield('Llanowar Elves', { label: 'theirs' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(TUTOR, { pay: true });
    g.passAll();
    g.act(0).chooseCards(OFFERING);
    g.act(0).chooseCards(OFFERING);
    g.act(0).chooseTargets('theirs');
    const d = choosePermanentDecision(g);
    expect(d).toMatchObject({ purpose: 'sacrifice', forCost: true, min: 1, max: 1 });
    expect(d.legal).toHaveLength(2);
    g.act(0).choosePermanents('mine');
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(OFFERING, 'stack', { seat: 0 });
    // The mana cost was not paid: only the tutor's two lands are tapped.
    expect(tappedLands(g)).toBe(2);
  });

  test('a card whose additional cost cannot be paid is not cast: it stays in the library, which is shuffled', () => {
    // No artifact or creature to sacrifice, so the card found cannot be cast (CR 118.3, 601.2h).
    const g = game([OFFERING]);
    g.act(0).cast(TUTOR, { pay: true });
    g.passAll();
    g.act(0).chooseCards(OFFERING);
    g.expect.pending('priority', 0);
    g.expect.zone(OFFERING, 'library', { seat: 0 });
    g.expect.stack([]);
    g.expect.eventLog([{ kind: 'libraryShuffled', seat: 0 }]);
  });
});

describe('finding nothing (CR 701.23b)', () => {
  test('the player may find no card: nothing is cast and the library is shuffled', () => {
    const g = game([BOLT, WHITE_WARD]);
    g.act(0).cast(TUTOR, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.expect.pending('priority', 0);
    g.expect.stack([]);
    g.expect.zone(BOLT, 'library', { seat: 0 });
    g.expect.zone(WHITE_WARD, 'library', { seat: 0 });
  });

  test('no red or white instant with mana value 4 or less: nobody is asked and the library is shuffled', () => {
    const g = game([COSTLY, STUDY, BLACK_WARD, BEARS]);
    g.act(0).cast(TUTOR, { pay: true });
    g.passAll();
    g.expect.pending('priority', 0);
    g.expect.stack([]);
    g.expect.zone(COSTLY, 'library', { seat: 0 });
  });
});

describe('as an ability, in a game of three players', () => {
  const three = () =>
    scenario({ seats: 3 })
      .seat(0)
      .battlefield(BLADE, 'Mountain', 'Plains')
      .library(BOLT, ...FILLER)
      .seat(1)
      .life(20)
      .library(WHITE_WARD, ...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the mana of the ability is paid, the card is not; the target may be any opponent', () => {
    const g = three();
    g.act(0).activate(BLADE, { pay: true });
    g.passAll();
    g.act(0).chooseCards(BOLT);
    g.act(0).chooseCards(BOLT);
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(2, 17);
    g.expect.life(1, 20);
    g.expect.zone(BOLT, 'graveyard', { seat: 0 });
    g.expect.zone(WHITE_WARD, 'library', { seat: 1 });
    g.expect.invariants();
  });
});

describe('the validator (SYNTHETIC)', () => {
  const broken = (change: (effect: Record<string, unknown>) => void) => {
    const card = JSON.parse(JSON.stringify(syntheticCard(TUTOR)));
    change(card.faces[0].spell.effect);
    return validateCard(card);
  };

  test('a search that casts its card has exactly one destination of one card', () => {
    expect(broken(() => {}).length).toBe(0);
    expect(
      broken((e) => {
        e.destinations = [
          { zone: 'cast', count: 1 },
          { zone: 'hand', count: 1 },
        ];
        e.max = 2;
      }).length,
    ).toBeGreaterThan(0);
    expect(
      broken((e) => {
        e.destinations = [{ zone: 'cast', count: 'rest' }];
      }).length,
    ).toBeGreaterThan(0);
  });

  test('only the searcher casts what they found, and it is one card that is not revealed away', () => {
    expect(
      broken((e) => {
        e.player = { kind: 'eachOpponent' };
      }).length,
    ).toBeGreaterThan(0);
    expect(
      broken((e) => {
        e.max = 2;
        e.destinations = [{ zone: 'cast', count: 2 }];
      }).length,
    ).toBeGreaterThan(0);
    expect(
      broken((e) => {
        e.zones = ['library', 'graveyard'];
        e.shuffle = false;
      }).length,
    ).toBeGreaterThan(0);
  });
});
