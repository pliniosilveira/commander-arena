// The Arcane Maelstrom deck, group 10 (Eon Frolicker): the real Oracle wording "When this creature enters, if you cast it, target opponent takes an extra turn after this one. Until your next
// turn, you and planeswalkers you control gain protection from that player." (the name replaced by ~ where the text said its own) goes through the grammar as a SYNTHETIC card with no override
// and is played through applyAction, so the nodes the parser writes are what the engine runs. Tables of three and four seats: the protection is from the one opponent the controller targeted.
// Pins: CR 702.16k (protection from a player: from each object that player controls), CR 702.16b (can't be targeted), CR 702.16e (damage prevented), CR 611.2a and 611.2c (the stated time; the
// permanents are those there as it resolves), CR 500.1 and 500.7 (an extra turn is a turn: "your next turn" is not the extra turn), CR 603.4 (the intervening "if you cast it"), CR 102.2.
// Rulings (2020-04-17, wotc, research only): protection from a player is protection from each object that player controls (an object with no controller: its owner); that player's creatures can
// still attack you or your planeswalkers, but the damage they would deal is prevented.
import { type PendingDecision, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const frolicker = parsed(
  'SYNTHETIC Eon Frolicker',
  'Creature — Elemental Otter',
  "Flying\nWhen this creature enters, if you cast it, target opponent takes an extra turn after this one. Until your next turn, you and planeswalkers you control gain protection from that player. (You and planeswalkers you control can't be targeted, dealt damage, or enchanted by anything controlled by that player.)",
  { manaCost: '{2}{U}{U}', colors: ['U'], power: '5', toughness: '5' },
);

const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

test('is a valid card: the extra turn and the protection name the same target opponent', () => {
  expect(validateCard(frolicker)).toEqual([]);
  const trigger = frolicker.faces[0]?.abilities.find((a) => a.kind === 'triggered');
  expect(trigger).toMatchObject({
    kind: 'triggered',
    interveningIf: { kind: 'wasCast' },
    targets: [{ id: 't1', what: { kind: 'player', filter: 'opponent' } }],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'extraTurn', player: { kind: 'target', id: 't1' } },
        {
          kind: 'grantProtectionFromPlayer',
          player: { kind: 'you' },
          objects: {
            kind: 'each',
            filter: { zone: 'battlefield', types: ['planeswalker'], controller: 'you' },
          },
          from: { kind: 'target', id: 't1' },
          duration: 'untilYourNextTurn',
        },
      ],
    },
  });
});

/** Seat 0 casts the Frolicker with a planeswalker out; each opponent has a Bolt and a Mountain. The trigger targets `chosen`. */
const board = (seats: 3 | 4, chosen: number): ScenarioGame => {
  let b = scenario({ seats })
    .define(frolicker)
    .seat(0)
    .library(...LIBRARY)
    .hand(frolicker.name)
    .battlefield('Island', { count: 4 })
    .battlefield(WALKER);
  for (let s = 1; s < seats; s += 1) {
    b = b
      .seat(s as 1 | 2 | 3)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain');
  }
  const g = b.at('precombatMain', { active: 0 }).build();
  g.act(0).cast(frolicker.name, { pay: true });
  g.passAll();
  g.expect.pending('targets', 0);
  g.act(0).chooseTargets({ player: chosen });
  g.passAll();
  return g;
};

/** What the seat's Bolt may target (the cast is cancelled). */
function boltTargets(g: ScenarioGame, seat: 1 | 2 | 3) {
  g.act(seat).cast(BOLT);
  const d: PendingDecision | null = g.state.pending;
  if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
  const legal = d.specs[0]?.legal ?? [];
  g.act(seat).cancel();
  return {
    players: legal.flatMap((t) => (t.kind === 'player' ? [t.seat] : [])),
    objects: legal.flatMap((t) => (t.kind === 'object' ? [t.id] : [])),
  };
}

describe.each([3, 4] as const)('%i seats', (seats) => {
  const others = Array.from({ length: seats - 1 }, (_, i) => (i + 1) as 1 | 2 | 3);

  test.each(others)(
    'targeting seat %i: that opponent takes the extra turn and cannot target me or my planeswalker',
    (chosen) => {
      const g = board(seats, chosen);
      expect(g.state.extraTurns).toEqual([chosen]);
      g.act(0).pass();
      const walker = g.id(WALKER);
      for (const seat of others) {
        expect(g.state.turn.prioritySeat).toBe(seat);
        const found = boltTargets(g, seat);
        if (seat === chosen) {
          expect(found.players, `seat ${seat} (chosen)`).not.toContain(0);
          expect(found.objects, `seat ${seat} (chosen)`).not.toContain(walker);
        } else {
          expect(found.players, `seat ${seat}`).toContain(0);
          expect(found.objects, `seat ${seat}`).toContain(walker);
        }
        if (seat !== others[others.length - 1]) g.act(seat).pass();
      }
    },
  );
});

test('three seats: the chosen opponent attacks me in the extra turn and the damage is prevented; the other opponent is not stopped later', () => {
  const g = scenario({ seats: 3 })
    .define(frolicker)
    .seat(0)
    .library(...LIBRARY)
    .hand(frolicker.name)
    .battlefield('Island', { count: 4 })
    .seat(1)
    .library(...LIBRARY)
    .battlefield('Grizzly Bears')
    .seat(2)
    .library(...LIBRARY)
    .battlefield('SYNTHETIC Vanilla 2/2')
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(frolicker.name, { pay: true });
  g.passAll();
  g.act(0).chooseTargets({ player: 1 });
  g.passAll();
  const start = g.state.turn.number;
  g.advanceTo('declareAttackers', { turn: start + 1 });
  expect(g.state.turn.activeSeat).toBe(1);
  g.act(1).declareAttackers([{ attacker: 'Grizzly Bears', target: { player: 0 } }]);
  g.advanceTo('combatDamage');
  g.expect.life(0, 40);
  g.advanceTo('declareAttackers', { turn: start + 3 });
  expect(g.state.turn.activeSeat).toBe(2);
  g.act(2).declareAttackers([{ attacker: 'SYNTHETIC Vanilla 2/2', target: { player: 0 } }]);
  g.advanceTo('combatDamage');
  g.expect.life(0, 38);
  g.expect.invariants();
});
