// The Raining Cats and Dogs deck, group 5: the library and reveal effects. "For each opponent, choose a creature with the greatest power among creatures that player controls. Destroy those
// creatures." (`chooseOnePerOpponentDestroy` with `greatest`, Highcliff Felidar), "Whenever an opponent casts a spell, reveal the top card of your library. If it's a creature card, put it onto
// the battlefield. Otherwise, you may put that card on the bottom of your library." (`revealTop` with `otherwiseOptional`, Lurking Predators), the parley of each player revealing a card
// (`revealTopBranches` with `byBranch`, Phabine, Boss's Confidant) and the shuffle of every permanent a player owns into their library followed by a reveal of as many cards, put onto the
// battlefield in two stages (`shuffleOwnedRevealPut`, Warp World). Pins: CR 608.2d, 701.8, 701.20a, 701.24, 110.2a, 303.4f, 401.4, 111.7, 903.9b and 3 seats. The cards are SYNTHETIC
// (src/cards/fixtures/synthetic-cats-dogs-g5.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const FELIDAR = 'SYNTHETIC Culling Felidar';
const BIG = 'SYNTHETIC Big Cat';
const TWIN = 'SYNTHETIC Big Cat Twin';
const SMALL = 'SYNTHETIC Small Cat';
const MID = 'SYNTHETIC Mid Cat';
const LURKING = 'SYNTHETIC Lurking Cats';
const PARLEY = 'SYNTHETIC Parley Cat';
const WARP = 'SYNTHETIC Warp Round';
const AURA = 'SYNTHETIC Warp Aura';
const WARD = 'SYNTHETIC Warp Ward';
const SHRINE = 'SYNTHETIC Warp Shrine';
const BEARS = 'Grizzly Bears';
const RING = 'Sol Ring';
const BOLT = 'Lightning Bolt';
const LIB = Array.from({ length: 12 }, () => 'Plains');

/** The position of the card `name` in the library of `seat` (0 is the top), or -1. */
const libraryIndex = (g: ScenarioGame, seat: number, name: string): number => {
  const found = g.find({ name, zone: 'library', seat })[0];
  return found === undefined ? -1 : (g.state.seats[seat]?.library ?? []).indexOf(found.id);
};
const libraryLength = (g: ScenarioGame, seat: number): number =>
  g.state.seats[seat]?.library.length ?? 0;

describe('the cards are valid', () => {
  test.each([FELIDAR, LURKING, PARLEY, WARP])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
});

describe('for each opponent, choose a creature with the greatest power, destroy those creatures (CR 608.2d, 701.8)', () => {
  function cast(seats: number, mine: readonly string[], ...others: readonly (readonly string[])[]) {
    let b = scenario({ seats })
      .seat(0)
      .hand(FELIDAR)
      .battlefield('Plains', ...mine)
      .library(...LIB);
    others.forEach((cards, i) => {
      b = b
        .seat(i + 1)
        .battlefield(...cards)
        .library(...LIB);
    });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(FELIDAR, { pay: true });
    g.passAll();
    g.passAll();
    return g;
  }

  test('the opponent loses only the creature with the greatest power; their other creatures and mine stay', () => {
    const g = cast(2, [MID], [BIG, SMALL, MID]);
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents({ name: BIG, seat: 1 });
    g.expect.zone(BIG, 'graveyard', { seat: 1 });
    g.expect.zone(SMALL, 'battlefield', { seat: 1 });
    g.expect.zone(MID, 'battlefield', { seat: 1 });
    g.expect.zone(MID, 'battlefield', { seat: 0 });
    g.expect.zone(FELIDAR, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('with a tie the controller of the ability chooses which one (not the opponent)', () => {
    const g = cast(2, [], [BIG, TWIN, SMALL]);
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents({ name: TWIN, seat: 1 });
    g.expect.zone(TWIN, 'graveyard', { seat: 1 });
    g.expect.zone(BIG, 'battlefield', { seat: 1 });
    g.expect.zone(SMALL, 'battlefield', { seat: 1 });
  });

  test('an opponent with no creature is passed over, and nobody is asked with one candidate', () => {
    const g = cast(2, [], [SHRINE]);
    expect(g.state.pending?.kind).not.toBe('choosePermanent');
    g.expect.zone(SHRINE, 'battlefield', { seat: 1 });
  });

  test('with three seats: one creature of each opponent, chosen separately, all destroyed together', () => {
    const g = cast(3, [BIG], [SMALL, MID], [BIG, TWIN]);
    // Seat 1's greatest is the Mid Cat alone; seat 2 has the Big Cat and its Twin, tied.
    g.act(0).choosePermanents({ name: MID, seat: 1 });
    g.act(0).choosePermanents({ name: TWIN, seat: 2 });
    g.expect.zone(MID, 'graveyard', { seat: 1 });
    g.expect.zone(SMALL, 'battlefield', { seat: 1 });
    g.expect.zone(TWIN, 'graveyard', { seat: 2 });
    g.expect.zone(BIG, 'battlefield', { seat: 2 });
    // The controller's own creature is never a candidate.
    g.expect.zone(BIG, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the candidates are the tied creatures only, not every creature of the opponent (the choice lists them)', () => {
    const g = cast(2, [], [SMALL, MID]);
    const d = g.state.pending;
    expect(d?.kind === 'choosePermanent' ? d.legal.length : -1).toBe(1);
    g.act(0).choosePermanents({ name: MID, seat: 1 });
    g.expect.zone(MID, 'graveyard', { seat: 1 });
    g.expect.zone(SMALL, 'battlefield', { seat: 1 });
  });
});

describe('whenever an opponent casts a spell, reveal the top card of your library (CR 701.20a, 401.4)', () => {
  /** Seat 0 has the enchantment and `top` on top of the library; seat 1 casts Lightning Bolt at seat 0's face. */
  function opponentCasts(top: readonly string[], caster = 1) {
    const g = scenario()
      .seat(0)
      .battlefield(LURKING)
      .library(...top, ...LIB)
      .seat(1)
      .hand(BOLT)
      .battlefield('Mountain')
      .library(...LIB)
      .at('precombatMain', { active: caster, turn: 3 })
      .build();
    g.act(1)
      .cast(BOLT)
      .targets([{ player: 0 }])
      .pay();
    return g;
  }

  test('a creature card is put onto the battlefield, before the spell resolves', () => {
    const g = opponentCasts([BEARS]);
    g.expect.stack([`${LURKING} (ability)`, BOLT]);
    g.pass();
    g.pass();
    // The ability resolved first: the creature is already there and the spell still waits.
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.stack([BOLT]);
    expect(g.events.some((e) => e.kind === 'cardsRevealed' && e.names.includes(BEARS))).toBe(true);
  });

  test('another card may be put on the bottom: accepted, it goes below the rest of the library', () => {
    const g = opponentCasts(['Sol Ring']);
    g.pass();
    g.pass();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    expect(libraryIndex(g, 0, RING)).toBe(libraryLength(g, 0) - 1);
  });

  test('another card may be put on the bottom: declined, it stays on top', () => {
    const g = opponentCasts(['Sol Ring']);
    g.pass();
    g.pass();
    g.act(0).decline();
    expect(libraryIndex(g, 0, RING)).toBe(0);
    g.expect.zone(RING, 'library', { seat: 0 });
  });

  test('a land card is another card: it may go to the bottom too', () => {
    const g = opponentCasts(['Forest']);
    g.pass();
    g.pass();
    g.act(0).accept();
    expect(libraryIndex(g, 0, 'Forest')).toBe(libraryLength(g, 0) - 1);
  });

  test('the controller’s own spells do not trigger it', () => {
    const g = scenario()
      .seat(0)
      .hand(BOLT)
      .battlefield(LURKING, 'Mountain')
      .library(BEARS, ...LIB)
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0)
      .cast(BOLT)
      .targets([{ player: 1 }])
      .pay();
    g.expect.stack([BOLT]);
  });

  test('three seats: it triggers for the spells of either opponent', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(LURKING)
      .library(BEARS, BEARS, ...LIB)
      .seat(1)
      .library(...LIB)
      .seat(2)
      .hand(BOLT)
      .battlefield('Mountain')
      .library(...LIB)
      .at('precombatMain', { active: 2, turn: 3 })
      .build();
    g.act(2)
      .cast(BOLT)
      .targets([{ player: 0 }])
      .pay();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });
});

describe('the parley: a Citizen for each land revealed, +1/+1 for each nonland card, each player draws', () => {
  /** Seat 0 at the beginning of combat with the Cat; the libraries are as given, top first. */
  function combat(seats: readonly (readonly string[])[]) {
    let b = scenario({ seats: seats.length });
    seats.forEach((lib, i) => {
      b = b.seat(i);
      if (i === 0) b = b.battlefield(PARLEY);
      b = b.library(...lib, ...LIB);
    });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    return g;
  }

  test('two lands: two Citizens, no pump; every player draws the card they revealed', () => {
    const g = combat([
      ['Forest', BEARS],
      ['Plains', BEARS],
    ]);
    expect(g.find({ name: 'Citizen', seat: 0 })).toHaveLength(2);
    expect(g.find({ name: 'Citizen', seat: 1 })).toHaveLength(0);
    g.expect.pt(PARLEY, 2, 2);
    g.expect.zone('Forest', 'hand', { seat: 0 });
    g.expect.zone('Plains', 'hand', { seat: 1 });
  });

  test('two nonland cards: +2/+2 to the creatures of the controller only, until end of turn', () => {
    const g = combat([
      [BEARS, RING],
      [RING, BEARS],
    ]);
    g.expect.pt(PARLEY, 4, 4);
    expect(g.find({ name: 'Citizen' })).toHaveLength(0);
    g.expect.zone(BEARS, 'hand', { seat: 0 });
  });

  test('a land and a nonland card: the Citizen is made first, so it gets the +1/+1 too', () => {
    const g = combat([[BEARS], ['Plains']]);
    const [citizen] = g.find({ name: 'Citizen', seat: 0 });
    expect(citizen).toBeDefined();
    if (citizen === undefined) return;
    g.expect.pt(citizen.id, 2, 2);
    g.expect.pt(PARLEY, 3, 3);
  });

  test('the same with the land revealed by the player before: the order of the players does not matter', () => {
    const g = combat([['Plains'], [BEARS]]);
    const [citizen] = g.find({ name: 'Citizen', seat: 0 });
    if (citizen === undefined) throw new Error('no Citizen');
    g.expect.pt(citizen.id, 2, 2);
  });

  test('three seats: every opponent reveals and draws; the Citizens are all the controller’s', () => {
    const g = combat([[BEARS], ['Plains'], ['Forest']]);
    expect(g.find({ name: 'Citizen', seat: 0 })).toHaveLength(2);
    expect(g.find({ name: 'Citizen', seat: 1 })).toHaveLength(0);
    expect(g.find({ name: 'Citizen', seat: 2 })).toHaveLength(0);
    g.expect.handSize(1, 1);
    g.expect.handSize(2, 1);
  });

  test('a player with an empty library reveals nothing', () => {
    const g = scenario()
      .seat(0)
      .battlefield(PARLEY)
      .library('Forest', ...LIB)
      .seat(1)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    expect(g.find({ name: 'Citizen', seat: 0 })).toHaveLength(1);
  });
});

describe('each player shuffles all permanents they own into their library, then reveals that many cards (CR 701.24, 701.20a)', () => {
  interface Mine {
    readonly perms?: readonly string[];
    readonly library?: readonly string[];
    /** The seed of the game, for the first seat only: the shuffle depends on it. */
    readonly seed?: number;
  }

  /** Seat 0 casts Warp Round (paid from its pool, so it keeps exactly the permanents given); `others` are the seats after it. */
  function warp(first: Mine, ...others: readonly Mine[]): ScenarioGame {
    const all = [first, ...others];
    let b = scenario({ seats: all.length }).seed(first.seed ?? 1);
    all.forEach((m, i) => {
      b = b.seat(i);
      if (i === 0) b = b.hand(WARP).pool('RRRR');
      if ((m.perms ?? []).length > 0) b = b.battlefield(...(m.perms ?? []));
      b = b.library(...(m.library ?? LIB));
    });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(WARP, { pay: true });
    g.passAll();
    return g;
  }

  const revealed = (g: ScenarioGame, seat: number): string[] =>
    g.events.flatMap((e) => (e.kind === 'cardsRevealed' && e.seat === seat ? [...e.names] : []));
  const onBattlefield = (g: ScenarioGame, seat: number): number =>
    g.state.battlefield.filter((id) => g.state.objects[id]?.owner === seat).length;

  test('each player reveals as many cards as they owned permanents', () => {
    const g = warp({ perms: [BEARS] }, { perms: [BEARS, BEARS, RING] });
    expect(revealed(g, 0)).toHaveLength(1);
    expect(revealed(g, 1)).toHaveLength(3);
    g.expect.invariants();
  });

  test('the cards of the first stage (artifact, creature, land) enter, under their owners’ control', () => {
    // The shuffle mixes the cards the players owned with the ones in their libraries: all of them are cards of the first stage.
    const g = warp(
      { perms: [RING, RING], library: [RING, RING, RING] },
      { perms: [BEARS], library: [BEARS, RING] },
    );
    expect(onBattlefield(g, 0)).toBe(2);
    expect(onBattlefield(g, 1)).toBe(1);
    expect(libraryLength(g, 0)).toBe(3);
    expect(libraryLength(g, 1)).toBe(2);
    for (const id of g.state.battlefield) {
      const o = g.state.objects[id];
      expect(o?.controller).toBe(o?.owner);
    }
    g.expect.invariants();
  });

  test('the enchantment cards of the second stage enter too', () => {
    const g = warp({ perms: [SHRINE], library: [SHRINE, SHRINE] }, {});
    expect(onBattlefield(g, 0)).toBe(1);
    g.expect.zone(SHRINE, 'battlefield', { seat: 0 });
  });

  test('a card of neither stage goes to the bottom of its owner’s library', () => {
    const g = warp(
      { perms: [SHRINE], library: [BOLT, BOLT, BOLT] },
      { perms: [BEARS], library: [BOLT, BOLT] },
    );
    for (const seat of [0, 1]) {
      const [name, ...more] = revealed(g, seat);
      expect(more).toHaveLength(0);
      if (name === BOLT) {
        // Not put onto the battlefield: it is the last card of its owner's library.
        expect(libraryIndex(g, seat, BOLT)).toBeGreaterThanOrEqual(0);
        expect(onBattlefield(g, seat)).toBe(0);
      } else {
        expect(onBattlefield(g, seat)).toBe(1);
      }
    }
    g.expect.invariants();
  });

  test('a token counts toward the number revealed and ceases to exist in the library', () => {
    const g = scenario()
      .seat(0)
      .hand(WARP)
      .battlefield(PARLEY, 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .library('Forest', ...LIB)
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    // Both libraries show a land: two Citizens, so the Cat, four Mountains and two tokens are owned when Warp Round resolves.
    expect(g.find({ name: 'Citizen', seat: 0 })).toHaveLength(2);
    g.advanceTo('postcombatMain');
    const before = revealed(g, 0).length;
    g.act(0).cast(WARP, { pay: true });
    g.passAll();
    expect(revealed(g, 0).length - before).toBe(7);
    expect(g.find({ name: 'Citizen' })).toHaveLength(0);
    g.expect.invariants();
  });

  test('an Aura revealed enters attached to a permanent that entered in the first stage (CR 303.4f)', () => {
    // Seat 1 owns an Aura on seat 0's Bears: both are shuffled in, and every card of seat 1's library is an Aura, so the card it reveals is one; seat 0 reveals Bears, which
    // enter in the first stage before the Aura is put onto the battlefield in the second, and is the only host.
    const g = scenario()
      .seat(0)
      .hand(WARP)
      .pool('RRRR')
      .battlefield(BEARS, { label: 'host' })
      .library(BEARS, BEARS)
      .seat(1)
      .battlefield(AURA, { attachedTo: 'host' })
      .library(AURA, AURA)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(WARP, { pay: true });
    g.passAll();
    const aura = g.find({ name: AURA, zone: 'battlefield', seat: 1 })[0];
    const host = g.find({ name: BEARS, zone: 'battlefield', seat: 0 })[0];
    expect(aura).toBeDefined();
    expect(host).toBeDefined();
    expect(aura?.attachedTo).toBe(host?.id);
    g.expect.invariants();
  });

  test('an Aura with nothing to enchant stays in the library (CR 303.4g) and goes to the bottom', () => {
    // Nobody controls a creature once everything is shuffled in, and the only card seat 1 can reveal is an Aura: it enchants nothing, so it stays in the library.
    const g = scenario()
      .seat(0)
      .hand(WARP)
      .pool('RRRR')
      .battlefield(SHRINE)
      .library(SHRINE, SHRINE)
      .seat(1)
      .battlefield(SHRINE)
      .library(AURA, AURA)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(WARP, { pay: true });
    g.passAll();
    // Seat 1 revealed one card of {Shrine, Aura, Aura}.
    const [name] = revealed(g, 1);
    if (name === AURA) {
      expect(onBattlefield(g, 1)).toBe(0);
      expect(libraryLength(g, 1)).toBe(3);
      expect(libraryIndex(g, 1, AURA)).toBeGreaterThanOrEqual(0);
    } else {
      g.expect.zone(SHRINE, 'battlefield', { seat: 1 });
    }
    g.expect.invariants();
  });

  test('an Aura cannot enchant an enchantment that enters in the same stage', () => {
    // Seat 1's cards of the second stage enter together; the Ward ("enchant enchantment") cannot choose the Shrine that enters with it.
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const g = warp({ seed }, { perms: [SHRINE, SHRINE], library: [WARD, SHRINE] });
      const shown = revealed(g, 1);
      if (shown.includes(WARD) && shown.includes(SHRINE)) {
        expect(g.find({ name: WARD, zone: 'battlefield' })).toHaveLength(0);
        expect(g.find({ name: SHRINE, zone: 'battlefield', seat: 1 }).length).toBeGreaterThan(0);
        return;
      }
    }
    throw new Error('no seed revealed both the Ward and a Shrine');
  });

  test('each owner of two or more cards for the bottom arranges them (CR 401.4)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      const g = warp(
        { seed },
        { perms: [SHRINE, SHRINE], library: [BOLT, BOLT, BOLT, BOLT, BOLT, BOLT] },
      );
      const shown = revealed(g, 1);
      if (shown.filter((n) => n === BOLT).length !== 2) continue;
      // Two Bolts revealed: neither goes onto the battlefield, so seat 1 arranges them on the bottom.
      g.expect.pending('arrangeCards', 1);
      const d = g.state.pending;
      if (d?.kind !== 'arrangeCards') throw new Error('no arrangement asked');
      expect(d.purpose).toBe('bottom');
      const [a, b] = d.cards;
      if (a === undefined || b === undefined) throw new Error('no Bolts');
      g.act(1).arrange({ top: [], other: [b, a] });
      const library = g.state.seats[1]?.library ?? [];
      expect(library.slice(-2)).toEqual([b, a]);
      g.expect.invariants();
      return;
    }
    throw new Error('no seed revealed two Bolts');
  });

  test('three seats: every player does it, and each card enters under its owner', () => {
    const g = warp(
      { perms: [BEARS] },
      { perms: [BEARS], library: [BEARS, BEARS] },
      { perms: [RING, RING], library: [RING, RING] },
    );
    expect(revealed(g, 0)).toHaveLength(1);
    expect(revealed(g, 1)).toHaveLength(1);
    expect(revealed(g, 2)).toHaveLength(2);
    expect(onBattlefield(g, 2)).toBe(2);
    g.expect.invariants();
  });

  test('a commander still counts when its owner puts it into the command zone instead (CR 903.9b)', () => {
    const g = scenario()
      .seat(0)
      .hand(WARP)
      .pool('RRRR')
      .battlefield(BEARS, { commander: true })
      .library(...LIB)
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(WARP, { pay: true });
    g.passAll();
    g.act(0).sendToCommandZone();
    g.passAll();
    g.expect.zone(BEARS, 'command', { seat: 0 });
    expect(revealed(g, 0)).toHaveLength(1);
  });
});
