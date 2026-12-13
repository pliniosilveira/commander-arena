// Radiant Performer's wording as the SYNTHETIC "Echo Performer" (`src/cards/fixtures/synthetic-performer.ts`; the cards package checks that the grammar lowers the real text to the same
// nodes): "choose target spell or ability that targets only a single permanent or player. Copy that spell or ability for each other permanent or player the spell or ability could target.
// Each copy targets a different one of those permanents and players." Pins CR 707.10 and 707.10e (a copy for each, put onto the stack and not cast, with a new target legal for each instance
// of the word "target"), CR 115.3 and 115.9c (what a spell or ability targets), CR 702.11b (hexproof). The CR text is not in this checkout: the numbers are the ones the code already cites.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const PERFORMER = 'SYNTHETIC Echo Performer'; // {3}{U}{R} 3/3 flash
const BOLT = 'Lightning Bolt'; // {R}: 3 damage to any target
const PAIRED = 'SYNTHETIC Paired Boost'; // two targets: a creature you control, a creature with flying
const ALTAR = 'SYNTHETIC Copy-Ability Altar'; // {1}, sacrifice a creature: 2 damage to target player
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const SPIDER = 'Giant Spider';
const HEXPROOF_BEAR = 'SYNTHETIC Hexproof Bear';
const UNSUMMON = 'Unsummon';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

test('the card is valid', () => {
  expect(validateCard(syntheticCard(PERFORMER))).toEqual([]);
});

/** What each object on the stack is: the card it is or copies, whose it is, whether it is a copy, and its targets (a creature by name, a player by seat). */
function stackOf(g: ScenarioGame) {
  return g.state.stack.map((id) => {
    const obj = g.state.objects[id];
    if (obj === undefined) throw new Error(`no object ${id}`);
    const cardId = obj.card ?? obj.copyOf;
    const card = cardId == null ? undefined : g.state.cards[cardId];
    const name = card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
    return {
      name,
      controller: obj.controller,
      copy: obj.copyOf !== undefined && obj.copyOf !== null,
      kind: obj.stack?.kind,
      targets: (obj.stack?.chosenTargets ?? []).map((t) => {
        if (t.kind === 'player') return `player ${t.seat}`;
        const target = g.state.objects[t.id];
        const targetCard = target?.card == null ? undefined : g.state.cards[target.card];
        return targetCard === undefined
          ? '?'
          : (g.state.definitions[targetCard.definition]?.name ?? '?');
      }),
    };
  });
}
const spells = (g: ScenarioGame) => stackOf(g).filter((s) => s.kind === 'spell');

/** Seat 1's spell is on the stack; seat 0 flashes the Performer in from the hand with its ability aimed at it. */
function performerGame(opts: {
  mine?: readonly string[];
  theirs?: readonly string[];
  seats?: 2 | 3 | 4;
}) {
  const seats = opts.seats ?? 2;
  let b = scenario({ seats })
    .seat(0)
    .hand(PERFORMER)
    .battlefield(...(opts.mine ?? []), 'Island', 'Island', 'Island', 'Island', 'Mountain')
    .library(...LIBRARY)
    .seat(1)
    .hand(BOLT, UNSUMMON, PAIRED)
    .battlefield(...(opts.theirs ?? []), 'Mountain', 'Mountain', 'Island')
    .library(...LIBRARY);
  for (let s = 2; s < seats; s += 1) b = b.seat(s as 2 | 3).library(...LIBRARY);
  return b.at('precombatMain', { active: 1, turn: 2 }).build();
}

/** Passes priority, for whoever has it, until `seat` has it. */
function passUntil(g: ScenarioGame, seat: number) {
  for (let i = 0; i < g.state.seats.length && g.deciding !== seat; i += 1) g.pass();
}

/**
 * Seat 1 has cast `spell` (the top of the stack, `targets` its targets); seat 0 passes priority to itself, flashes in the Performer from the hand, lets it resolve and aims the
 * ability that goes on the stack at the spell (`aim`).
 */
function flashPerformer(g: ScenarioGame, aim: string, seat = 0) {
  passUntil(g, seat); // the other seats pass priority, seat 0 gets it
  g.act(seat as 0).cast(PERFORMER, { pay: true });
  for (let i = 0; i < g.state.seats.length; i += 1) g.pass(); // everyone passes: the Performer resolves
  if (g.state.pending?.kind === 'targets') {
    g.act(seat as 0).chooseTargets({ name: aim, zone: 'stack' });
  }
  for (let i = 0; i < g.state.seats.length; i += 1) g.pass(); // everyone passes: the ability resolves and the copies are on the stack
}

describe('a spell that targets only one permanent or player is copied for each other permanent and player it could target', () => {
  test('Lightning Bolt on a creature: a copy for every other creature and for each player, all under the Performer controller', () => {
    const g = performerGame({ mine: [BEARS], theirs: [SPIDER] });
    g.act(1).cast(BOLT, { targets: [BEARS], pay: true });
    flashPerformer(g, BOLT);
    // The Performer itself is a creature the Bolt could target; the original keeps its target.
    const stack = spells(g);
    expect(stack[0]).toEqual({
      name: BOLT,
      controller: 1,
      copy: false,
      kind: 'spell',
      targets: [BEARS],
    });
    const copies = stack.slice(1);
    expect(copies.every((c) => c.copy && c.controller === 0 && c.name === BOLT)).toBe(true);
    expect(copies.map((c) => c.targets[0]).sort()).toEqual(
      [SPIDER, PERFORMER, 'player 0', 'player 1'].sort(),
    );
    expect(copies.every((c) => c.targets.length === 1)).toBe(true);
    g.expect.invariants();
  });

  test('every copy resolves against its own target and the original resolves last', () => {
    const g = performerGame({ mine: [BEARS], theirs: [SPIDER] });
    g.act(1).cast(BOLT, { targets: [BEARS], pay: true });
    flashPerformer(g, BOLT);
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(PERFORMER, 'graveyard', { seat: 0 });
    g.expect.life(0, 37);
    g.expect.life(1, 37);
    g.expect.invariants();
  });

  test('a spell aimed at a player is copied for the other players and for every creature', () => {
    const g = performerGame({ mine: [BEARS], theirs: [SPIDER] });
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    flashPerformer(g, BOLT);
    const copies = spells(g).slice(1);
    expect(spells(g)[0]?.targets).toEqual(['player 0']);
    expect(copies.map((c) => c.targets[0]).sort()).toEqual(
      [BEARS, SPIDER, PERFORMER, 'player 1'].sort(),
    );
  });

  test('a target that is not legal for the copy gets none: a hexproof creature of the opponent of the copy controller', () => {
    const g = performerGame({ mine: [BEARS], theirs: [HEXPROOF_BEAR] });
    g.act(1).cast(BOLT, { targets: [BEARS], pay: true });
    flashPerformer(g, BOLT);
    const targets = spells(g)
      .slice(1)
      .map((c) => c.targets[0]);
    expect(targets).not.toContain(HEXPROOF_BEAR);
    expect(targets).toContain(PERFORMER);
  });

  test('a copy is not cast: the stack holds the copies as spells that were never cast', () => {
    const g = performerGame({ mine: [BEARS] });
    g.act(1).cast(BOLT, { targets: [BEARS], pay: true });
    flashPerformer(g, BOLT);
    // CR 707.10: a copy is put onto the stack, not cast: only the Bolt and the Performer were cast.
    expect(g.events.filter((e) => e.kind === 'spellCast')).toHaveLength(2);
    expect(g.events.filter((e) => e.kind === 'spellCopied').length).toBeGreaterThan(0);
  });

  test('a spell with two targets that are the same creature is one permanent: it is copied', () => {
    const g = performerGame({ mine: [ANGEL, BEARS], theirs: [ANGEL] });
    const theirAngel = { name: ANGEL, seat: 1 } as const;
    g.act(1).cast(PAIRED, { targets: [theirAngel, theirAngel], pay: true });
    flashPerformer(g, PAIRED);
    const copies = spells(g).slice(1);
    // Both instances of "target" become the one other permanent, and it must be a legal target for each ("creature you control" for the copy's controller, and a creature with flying):
    // only the Angel of seat 0 is.
    expect(copies.map((c) => [c.controller, c.targets])).toEqual([[0, [ANGEL, ANGEL]]]);
    const top = g.state.stack.at(-1);
    const aimed = top === undefined ? [] : (g.state.objects[top]?.stack?.chosenTargets ?? []);
    expect(
      aimed.map((t) => (t.kind === 'object' ? g.state.objects[t.id]?.controller : -1)),
    ).toEqual([0, 0]);
  });

  test('a spell with two different targets is not a legal choice for the ability', () => {
    const g = performerGame({ mine: [ANGEL, BEARS], theirs: [ANGEL, SPIDER] });
    g.act(1).cast(PAIRED, { targets: [SPIDER, { name: ANGEL, seat: 1 }], pay: true });
    g.pass();
    g.act(0).cast(PERFORMER, { pay: true });
    g.pass();
    g.pass();
    // The only spell on the stack targets two permanents: there is nothing to choose, the ability has no legal target and is removed.
    expect(g.state.pending?.kind).not.toBe('targets');
    expect(stackOf(g).filter((s) => s.kind === 'ability')).toHaveLength(0);
    expect(spells(g).filter((s) => s.copy)).toHaveLength(0);
  });

  test('a spell that targets nothing but is not on a permanent or player is not a legal choice either', () => {
    const g = performerGame({ mine: [BEARS] });
    g.act(1).cast(UNSUMMON, { targets: [BEARS], pay: true });
    flashPerformer(g, UNSUMMON);
    // Unsummon targets a creature: legal; every other creature gets a copy and the players do not.
    const targets = spells(g)
      .slice(1)
      .map((c) => c.targets[0]);
    expect(targets).toEqual([PERFORMER]);
  });
});

describe('an activated ability on the stack is copied the same way', () => {
  test('"deals 2 damage to target player": a copy for each other player, controlled by the Performer controller', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand(PERFORMER)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Mountain')
      .library(...LIBRARY)
      .seat(1)
      .battlefield(ALTAR, BEARS, 'Mountain')
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).activate(ALTAR, { targets: [{ player: 0 }], pay: true });
    passUntil(g, 0);
    g.act(0).cast(PERFORMER, { pay: true });
    for (let i = 0; i < 3; i += 1) g.pass();
    if (g.state.pending?.kind === 'targets') {
      const d = g.state.pending;
      expect(d.specs[0]?.legal).toHaveLength(1);
      g.act(0).chooseTargets({ name: ALTAR, zone: 'stack' });
    }
    for (let i = 0; i < 3; i += 1) g.pass();
    const abilities = stackOf(g).filter((s) => s.kind === 'ability' && s.targets.length > 0);
    expect(abilities.map((a) => [a.controller, a.targets[0]])).toEqual([
      [1, 'player 0'],
      [0, 'player 1'],
      [0, 'player 2'],
    ]);
    g.passAll();
    g.expect.life(0, 38);
    g.expect.life(1, 38);
    g.expect.life(2, 38);
    g.expect.invariants();
  });
});

describe('3 and 4 seats: the other players are legal targets too', () => {
  test.each([3, 4] as const)('%i seats: a copy for each other player', (seats) => {
    const g = performerGame({ seats, mine: [BEARS] });
    g.act(1).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    flashPerformer(g, BOLT);
    const copies = spells(g).slice(1);
    const players = copies.map((c) => c.targets[0]).filter((t) => t?.startsWith('player'));
    expect(players.sort()).toEqual(
      Array.from({ length: seats }, (_, i) => `player ${i}`)
        .filter((p) => p !== 'player 1')
        .sort(),
    );
    expect(copies.every((c) => c.controller === 0)).toBe(true);
  });
});

describe('no other legal target: no copies', () => {
  test('both instances of "target" must be legal for the copy: none is, so there is none', () => {
    const g = performerGame({ mine: [], theirs: [ANGEL] });
    g.act(1).cast(PAIRED, { targets: [ANGEL, ANGEL], pay: true });
    flashPerformer(g, PAIRED);
    // The Performer is a creature its controller has but has no flying: nothing else is a legal target for both.
    expect(spells(g)).toHaveLength(1);
    expect(spells(g).filter((s) => s.copy)).toHaveLength(0);
    g.expect.invariants();
  });
});

describe('the ability needs the creature to have been cast from the hand', () => {
  test('put onto the battlefield without being cast, it does nothing', () => {
    const g = scenario()
      .seat(0)
      .battlefield(PERFORMER)
      .library(...LIBRARY)
      .seat(1)
      .hand(BOLT)
      .battlefield('Mountain')
      .library(...LIBRARY)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    expect(spells(g)).toHaveLength(1);
  });
});
