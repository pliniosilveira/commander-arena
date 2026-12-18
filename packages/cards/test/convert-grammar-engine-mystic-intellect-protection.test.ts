// The Mystic Intellect deck (issue 204), the protection, base power and toughness and prevention group: the real Oracle text of Pristine Angel, Cliffside Rescuer, Mass Diminish and Prismatic
// Strands goes through the grammar as SYNTHETIC cards with no override and is played through applyAction, so the nodes the parser writes are what the engine runs.
// Pins: CR 702.16g and 702.16h (protection from artifacts and from each color is several protections), CR 611.3a (a static ability that applies while its permanent is untapped), CR 702.16i and
// 702.16k (protection from each opponent), CR 613.4b and 613.4c (base power and toughness in layer 7b, counters on top), CR 611.2c (the creatures fixed as it resolves; a prevention effect read
// as the damage would be dealt), CR 500.1 (until your next turn), CR 608.2d (a color chosen as the spell resolves), CR 615.1 and 609.7a (a shield for the damage of sources).
// Rulings (research only): Cliffside Rescuer 2019-08-23 (the opponents fixed as it resolves; protection from a player is from each object they control); Mass Diminish 2019-08-23 (only the
// creatures the player controls as it resolves; counters and "+N/+N" still apply; marked damage may become lethal; the player is the target, not the creatures).
import { type PendingDecision, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

const angel = parsed(
  'SYNTHETIC Pristine Angel',
  'Creature — Angel',
  'Flying\nAs long as this creature is untapped, it has protection from artifacts and from each color.\nWhenever you cast a spell, you may untap this creature.',
  { manaCost: '{4}{W}{W}', colors: ['W'], power: '4', toughness: '4' },
);
const rescuer = parsed(
  'SYNTHETIC Cliffside Rescuer',
  'Creature — Kor Soldier',
  "Vigilance\n{T}, Sacrifice this creature: Target permanent you control gains protection from each of your opponents until end of turn. (It can't be blocked, targeted, dealt damage, enchanted, or equipped by anything controlled by those players.)",
  { manaCost: '{1}{W}', colors: ['W'], power: '2', toughness: '2' },
);
const diminish = parsed(
  'SYNTHETIC Mass Diminish',
  'Sorcery',
  'Until your next turn, creatures target player controls have base power and toughness 1/1.\nFlashback {3}{U} (You may cast this card from your graveyard for its flashback cost. Then exile it.)',
  { manaCost: '{1}{U}', colors: ['U'] },
);
const strands = parsed(
  'SYNTHETIC Prismatic Strands',
  'Instant',
  'Prevent all damage that sources of the color of your choice would deal this turn.\nFlashback—Tap an untapped white creature you control. (You may cast this card from your graveyard for its flashback cost. Then exile it.)',
  { manaCost: '{2}{W}', colors: ['W'] },
);
const golem = parsed('SYNTHETIC Iron Golem', 'Artifact Creature — Golem', '', {
  manaCost: '{3}',
  colors: [],
  power: '3',
  toughness: '3',
});

/** What the seat's Bolt may target (the cast is cancelled). */
function boltTargets(g: ScenarioGame, seat: 0 | 1 | 2) {
  g.act(seat).cast(BOLT);
  const d: PendingDecision | null = g.state.pending;
  if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
  const legal = d.specs[0]?.legal ?? [];
  g.act(seat).cancel();
  return legal.flatMap((t) => (t.kind === 'object' ? [t.id] : []));
}

test('the four cards are valid', () => {
  for (const card of [angel, rescuer, diminish, strands, golem]) {
    expect(validateCard(card), card.name).toEqual([]);
  }
});

describe('Pristine Angel: protection from artifacts and from each color while untapped', () => {
  const board = (tapped: boolean) =>
    scenario()
      .define(angel)
      .define(golem)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(angel.name, { tapped })
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain', golem.name)
      .at('precombatMain', { active: 1 })
      .build();

  test('untapped, a red spell cannot target it; tapped, it can', () => {
    const untapped = board(false);
    expect(boltTargets(untapped, 1)).not.toContain(untapped.id(angel.name));
    const tapped = board(true);
    expect(boltTargets(tapped, 1)).toContain(tapped.id(angel.name));
  });

  test('untapped, it blocks a colorless artifact creature and its damage is prevented', () => {
    const g = board(false);
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([{ attacker: golem.name, target: { player: 0 } }]);
    g.passAll();
    g.act(0).declareBlockers([{ blocker: angel.name, attacker: golem.name }]);
    g.advanceTo('endOfCombat');
    g.expect.damage(angel.name, 0);
    g.expect.zone(golem.name, 'graveyard', { seat: 1 });
  });
});

describe('Cliffside Rescuer: protection from each of your opponents, three seats', () => {
  test('neither opponent can target the permanent; its controller can', () => {
    const g = scenario({ seats: 3 })
      .define(rescuer)
      .seat(0)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain', rescuer.name, BEARS)
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .seat(2)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(rescuer.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(rescuer.name, 'graveyard', { seat: 0 });
    const bears = g.id(BEARS);
    expect(boltTargets(g, 0)).toContain(bears);
    g.act(0).pass();
    expect(boltTargets(g, 1)).not.toContain(bears);
    g.act(1).pass();
    expect(boltTargets(g, 2)).not.toContain(bears);
  });
});

describe('Mass Diminish: the creatures of the target player are 1/1 until my next turn, three seats', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(diminish)
      .seat(0)
      .library(...LIBRARY)
      .hand(diminish.name)
      .battlefield('Island', 'Island')
      .battlefield('SYNTHETIC Vanilla 3/3', { label: 'mine' })
      .seat(1)
      .library(...LIBRARY)
      .hand(BEARS)
      .battlefield('Forest', 'Forest')
      .battlefield('SYNTHETIC Vanilla 3/3', { label: 'big' })
      .battlefield('SYNTHETIC Vanilla 3/3', { label: 'countered', counters: { '+1/+1': 1 } })
      .battlefield('SYNTHETIC Vanilla 3/3', { label: 'hurt', damage: 1 })
      .seat(2)
      .library(...LIBRARY)
      .battlefield('SYNTHETIC Vanilla 3/3', { label: 'other' })
      .at('precombatMain', { active: 0 })
      .build();
  const cast = () => {
    const g = board();
    g.act(0).cast(diminish.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    return g;
  };

  test("the target player's creatures are 1/1, a +1/+1 counter still applies, and marked damage becomes lethal", () => {
    const g = cast();
    g.expect.pt('big', 1, 1);
    g.expect.pt('countered', 2, 2);
    expect(g.find({ name: 'SYNTHETIC Vanilla 3/3', zone: 'graveyard', seat: 1 })).toHaveLength(1);
  });

  test("the other players' creatures, mine included, are not affected", () => {
    const g = cast();
    g.expect.pt('other', 3, 3);
    g.expect.pt('mine', 3, 3);
  });

  test('a creature that player begins to control later is not 1/1, and it ends as my next turn begins', () => {
    const g = cast();
    const start = g.state.turn.number;
    g.advanceTo('precombatMain', { turn: start + 1 });
    expect(g.state.turn.activeSeat).toBe(1);
    g.act(1).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.pt(BEARS, 2, 2);
    g.expect.pt('big', 1, 1);
    g.advanceTo('upkeep', { turn: start + 3 });
    expect(g.state.turn.activeSeat).toBe(0);
    g.expect.pt('big', 3, 3);
  });
});

describe('Prismatic Strands: the color is chosen as it resolves', () => {
  test('red chosen: a red spell deals no damage this turn, and the next turn it does', () => {
    const g = scenario()
      .define(strands)
      .seat(0)
      .library(...LIBRARY)
      .hand(strands.name)
      .battlefield('Plains', 'Plains', 'Plains')
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT, BOLT)
      .battlefield('Mountain', 'Mountain')
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).pass();
    g.act(0).cast(strands.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('R');
    const life = g.state.seats[0]?.life ?? 0;
    g.act(1).cast({ name: BOLT, zone: 'hand', nth: 0 }, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, life);
    g.advanceTo('upkeep', { turn: g.state.turn.number + 1 });
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, life - 3);
  });
});
