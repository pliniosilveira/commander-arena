// "Target opponent takes an extra turn after this one. Until your next turn, you and planeswalkers you control gain protection from that player." (Eon Frolicker, Arcane Maelstrom deck,
// group 10): `grantProtectionFromPlayer`, protection from ONE player the effect names with a selector (here the target opponent), for the controller and the planeswalkers they control as it
// resolves, until the controller's next turn. The tests play three seats: the point of the card is that the other opponent is not stopped.
// Pins: CR 702.16k (protection from a player: from each object that player controls and each they own that nobody else controls; no targeting, no Auras, no equipping, no blocking, all
// damage from those sources prevented), CR 702.16b (can't be targeted), CR 702.16e (damage is prevented), CR 611.2a and 611.2c (the effect lasts the stated time and affects only the
// permanents there as it resolves), CR 500.1 and 500.7 (an extra turn is a turn: "until your next turn" is the controller's next turn, not the extra turn after it), CR 113.7a (last-known
// information of a source that has left), CR 102.2 (every other player is an opponent in a multiplayer game), CR 508.1b (a creature may attack a player or planeswalker with protection from it).
// Rulings of the card (2020-04-17, wotc, from the deck issue's rulings comment): protection from a player is protection from each object that player controls (an object with no controller:
// its owner); their creatures can still attack you or your planeswalkers, but the damage they would deal is prevented.
// The cards are SYNTHETIC; defined here.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import type { ObjectId } from '../src/ids';
import { type CardDefinition, type PendingDecision, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const FROLIC = 'SYNTHETIC Frolic Spell'; // sorcery: target opponent takes an extra turn; you and your planeswalkers gain protection from that player until your next turn
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const FLASH_WALKER = 'SYNTHETIC Flash Walker'; // a planeswalker with flash (it can enter after the Frolic resolved)
const BIG = 'SYNTHETIC Vanilla 3/3';
const SMALL = 'SYNTHETIC Vanilla 2/2';
const SPITE = 'SYNTHETIC Spite Imp'; // when it dies, 2 damage to any target
const SHIELD_ONLY = 'SYNTHETIC Shield Spell'; // protection from each opponent, no planeswalkers
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

const EXTRA_TURN: Effect = { kind: 'extraTurn', player: { kind: 'target', id: 't1' } };
const PROTECT: Effect = {
  kind: 'grantProtectionFromPlayer',
  player: { kind: 'you' },
  objects: {
    kind: 'each',
    filter: { zone: 'battlefield', types: ['planeswalker'], controller: 'you' },
  },
  from: { kind: 'target', id: 't1' },
  duration: 'untilYourNextTurn',
};

const spell = (name: string, effects: readonly Effect[], cost: readonly string[]): CardDefinition =>
  singleFaceCard({
    name,
    manaCost: [...cost],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: 'SYNTHETIC',
    spell: {
      targets: [{ id: 't1', what: { kind: 'player', filter: 'opponent' } }],
      effect: { kind: 'sequence', effects: [...effects] },
    },
  });

const frolic = spell(FROLIC, [EXTRA_TURN, PROTECT], ['1']);
const shield = singleFaceCard({
  name: SHIELD_ONLY,
  manaCost: ['1'],
  types: ['sorcery'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC',
  spell: {
    effect: {
      kind: 'grantProtectionFromPlayer',
      player: { kind: 'you' },
      from: { kind: 'eachOpponent' },
      duration: 'untilYourNextTurn',
    },
  },
});
const flashWalker = singleFaceCard({
  name: FLASH_WALKER,
  manaCost: ['1'],
  types: ['planeswalker'],
  colors: [],
  colorIdentity: [],
  loyalty: 4,
  oracleText: 'Flash',
  abilities: [{ kind: 'keyword', keyword: { kind: 'flash' } }],
});
const spite = singleFaceCard({
  name: SPITE,
  manaCost: ['1', 'R'],
  types: ['creature'],
  subtypes: ['Imp'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 2,
  toughness: 1,
  oracleText: 'When this creature dies, it deals 2 damage to any target.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'dies', what: { kind: 'this' } },
      targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
      effect: { kind: 'dealDamage', amount: 2, to: { kind: 'target', id: 't1' } },
    },
  ],
});

/** Seat 0 holds the Frolic with the walker out; seats 1 and 2 each have a creature and a Bolt with a Mountain. */
const table = (extra: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario> = (b) => b) =>
  extra(
    scenario({ seats: 3 })
      .define(frolic)
      .define(shield)
      .define(flashWalker)
      .define(spite)
      .seat(0)
      .hand(FROLIC, FLASH_WALKER)
      .library(...LIBRARY)
      .battlefield('Island', 'Island', 'Island', WALKER)
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain', BIG)
      .seat(2)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain', SMALL),
  );

/** The turn `later` turns after the one the game is in (an extra turn counts as one): seat 1's extra turn is 1, its own turn 2, seat 2's turn 3 and my next turn 4. */
const inTurns = (g: ScenarioGame, later: number): number => g.state.turn.number + later;

const cast = (g: ScenarioGame) => {
  g.act(0).cast(FROLIC, { targets: [{ player: 1 }], pay: true });
  g.passAll();
  return g;
};

/** What the seat's Bolt may target (the cast is cancelled): the players and the objects. */
function boltTargets(g: ScenarioGame, seat: 1 | 2): { players: number[]; objects: ObjectId[] } {
  g.act(seat).cast(BOLT);
  const d: PendingDecision | null = g.state.pending;
  if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
  const legal = d.specs[0]?.legal ?? [];
  const found = {
    players: legal.flatMap((t) => (t.kind === 'player' ? [t.seat] : [])),
    objects: legal.flatMap((t) => (t.kind === 'object' ? [t.id] : [])),
  };
  g.act(seat).cancel();
  return found;
}

describe('the node is valid', () => {
  test('validateCard finds nothing in the Frolic, the Shield or the flash walker', () => {
    for (const card of [frolic, shield, flashWalker, spite]) {
      expect(validateCard(card)).toEqual([]);
    }
  });

  test('the duration is end of turn or until your next turn; a target must be declared', () => {
    const bad = (patch: Record<string, unknown>) =>
      validateCard(spell('SYNTHETIC Bad Frolic', [{ ...PROTECT, ...patch } as Effect], ['1'])).map(
        (i) => i.message,
      );
    expect(bad({ duration: 'permanent' }).join()).toMatch(
      /until end of turn or until the next turn/,
    );
    expect(bad({ from: { kind: 'target', id: 't9' } }).length).toBeGreaterThan(0);
    expect(bad({ duration: 'untilEndOfTurn' })).toEqual([]);
  });
});

describe('protection from the target opponent only (CR 702.16k, 702.16b, 102.2)', () => {
  test('the chosen opponent cannot target me or my planeswalker; the other opponent can', () => {
    const g = cast(table().at('precombatMain', { active: 0 }).build());
    g.act(0).pass();
    const walker = g.id(WALKER);
    expect(boltTargets(g, 1)).toEqual({
      players: [1, 2],
      objects: expect.not.arrayContaining([walker]),
    });
    expect(boltTargets(g, 1).players).not.toContain(0);
    g.act(1).pass();
    const other = boltTargets(g, 2);
    expect(other.players).toContain(0);
    expect(other.objects).toContain(walker);
    g.expect.invariants();
  });

  test('the creatures of the chosen opponent may attack me and my planeswalker, but their damage is prevented (ruling)', () => {
    const g = cast(table().at('precombatMain', { active: 0 }).build());
    // Seat 1 takes the extra turn right after this one (CR 500.7): its 3/3 attacks me.
    g.advanceTo('declareAttackers', { turn: inTurns(g, 1) });
    expect(g.state.turn.activeSeat).toBe(1);
    g.act(1).declareAttackers([{ attacker: BIG, target: { player: 0 } }]);
    g.advanceTo('combatDamage');
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('the same attack at my planeswalker takes no loyalty off it', () => {
    const g = cast(table().at('precombatMain', { active: 0 }).build());
    g.advanceTo('declareAttackers', { turn: inTurns(g, 1) });
    g.act(1).declareAttackers([{ attacker: BIG, target: WALKER }]);
    g.advanceTo('combatDamage');
    g.expect.counters(WALKER, { loyalty: 4 });
  });

  test('the other opponent still hurts me and my planeswalker with the same attack', () => {
    const g = cast(table().at('precombatMain', { active: 0 }).build());
    g.advanceTo('declareAttackers', { turn: inTurns(g, 3) });
    expect(g.state.turn.activeSeat).toBe(2);
    g.act(2).declareAttackers([{ attacker: SMALL, target: { player: 0 } }]);
    g.advanceTo('combatDamage');
    g.expect.life(0, 38);
  });

  test('the other opponent hits my planeswalker for loyalty', () => {
    const g = cast(table().at('precombatMain', { active: 0 }).build());
    g.advanceTo('declareAttackers', { turn: inTurns(g, 3) });
    g.act(2).declareAttackers([{ attacker: SMALL, target: WALKER }]);
    g.advanceTo('combatDamage');
    g.expect.counters(WALKER, { loyalty: 2 });
  });

  test('the opponent who takes the extra turn is the one the protection is from (not the first opponent in seat order)', () => {
    const g = table().at('precombatMain', { active: 0 }).build();
    g.act(0).cast(FROLIC, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    expect(g.state.extraTurns).toEqual([2]);
    g.act(0).pass();
    const one = boltTargets(g, 1);
    expect(one.players).toContain(0);
    expect(one.objects).toContain(g.id(WALKER));
    g.act(1).pass();
    const two = boltTargets(g, 2);
    expect(two.players).not.toContain(0);
    expect(two.objects).not.toContain(g.id(WALKER));
  });
});

describe('"until your next turn" (CR 500.1, 611.2a)', () => {
  test('it lasts through the extra turn and the turns of the others, and ends as my next turn begins', () => {
    const g = cast(table().at('precombatMain', { active: 0 }).build());
    const start = g.state.turn.number;
    g.advanceTo('precombatMain', { turn: start + 2 });
    expect(g.state.turn.activeSeat).toBe(1);
    expect(boltTargets(g, 1).players).not.toContain(0);
    g.advanceTo('precombatMain', { turn: start + 3 });
    expect(g.state.turn.activeSeat).toBe(2);
    expect(boltTargets(g, 2).players).toContain(0); // the other opponent never was stopped
    g.advanceTo('precombatMain', { turn: start + 4 });
    expect(g.state.turn.activeSeat).toBe(0);
    g.act(0).pass();
    const now = boltTargets(g, 1);
    expect(now.players).toContain(0);
    expect(now.objects).toContain(g.id(WALKER));
  });
});

describe('the permanents are fixed as the effect resolves (CR 611.2c)', () => {
  test('a planeswalker that enters afterwards has no protection', () => {
    const g = cast(table().at('precombatMain', { active: 0 }).build());
    g.act(0).cast(FLASH_WALKER, { pay: true });
    g.passAll();
    g.expect.zone(FLASH_WALKER, 'battlefield', { seat: 0 });
    g.act(0).pass();
    const found = boltTargets(g, 1);
    expect(found.objects).toContain(g.id(FLASH_WALKER));
    expect(found.objects).not.toContain(g.id(WALKER));
    expect(found.players).not.toContain(0);
  });
});

describe('a source that has left the battlefield is read as it last was (CR 113.7a, 702.16k)', () => {
  test('the death trigger of the chosen opponent creature cannot target me or my planeswalker', () => {
    const g = cast(
      table((b) => b.seat(1).battlefield(SPITE))
        .at('precombatMain', { active: 0 })
        .build(),
    );
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast(BOLT, { targets: [SPITE], pay: true });
    g.passAll();
    g.expect.zone(SPITE, 'graveyard', { seat: 1 });
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    const legal = d.specs[0]?.legal ?? [];
    const players = legal.flatMap((t) => (t.kind === 'player' ? [t.seat] : []));
    expect(players).not.toContain(0);
    expect(players).toEqual(expect.arrayContaining([1, 2]));
    expect(legal.flatMap((t) => (t.kind === 'object' ? [t.id] : []))).not.toContain(g.id(WALKER));
  });
});

describe('protection from each opponent (the selector names several players)', () => {
  test('no opponent can target the player; nothing is given to permanents when none are named', () => {
    const g = table((b) => b.seat(0).hand(SHIELD_ONLY))
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SHIELD_ONLY, { pay: true });
    g.passAll();
    g.act(0).pass();
    const one = boltTargets(g, 1);
    expect(one.players).not.toContain(0);
    expect(one.objects).toContain(g.id(WALKER));
    g.act(1).pass();
    expect(boltTargets(g, 2).players).not.toContain(0);
  });
});
